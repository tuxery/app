// Server-only, same split as `~/catalog` — must only ever be referenced
// inside a routeLoader$/RequestHandler `$` callback. `UNSPLASH_ACCESS_KEY`
// comes from OpenBao in dev (see `vite.config.ts`), a Worker secret
// in production, never a
// VITE_-prefixed var, so it never reaches the client bundle.

import { safeFetch } from "helpers4/promise";
import type { ServerEnv } from "~/server-env";

const UNSPLASH_API = "https://api.unsplash.com";

// Placeholder direction, not a final choice — a clean, dark/abstract shot
// reads well with light text over it and isn't too busy for a hero
// background. Swap freely once there's a concrete collection/series in
// mind (the original ask: "une série ou une collection Unsplash").
const HERO_QUERY = "abstract technology dark";

interface UnsplashRandomPhotoResponse {
  urls: { regular: string };
  links: { html: string; download_location: string };
  user: { name: string; links: { html: string } };
}

export interface HeroBackgroundPhoto {
  imageUrl: string;
  photoUrl: string;
  photographerName: string;
  photographerUrl: string;
}

// Unsplash's demo tier allows 50 requests an hour, shared by production, the
// Previews and local dev. So one photo serves everybody for a day, kept in
// Workers KV (`HERO_BACKGROUND_KV`, see wrangler.jsonc) and, once read, in the
// isolate's memory. Memory alone isn't enough: most requests in production
// reach a cold isolate, and each one asking Unsplash used the quota up.
const KV_KEY = "hero-background";
const PHOTO_TTL_MS = 24 * 60 * 60 * 1000;
// After a refusal or an outage (the quota resets every hour).
const RETRY_AFTER_FAILURE_MS = 30 * 60 * 1000;
// How long a page may wait for Unsplash when there is no photo at all yet.
const FIRST_PHOTO_TIMEOUT_MS = 1000;
// How long one background refresh keeps this isolate from starting another.
const REFRESH_LOCK_MS = 30 * 1000;

interface StoredPhoto {
  photo: HeroBackgroundPhoto | null;
  /** When to ask Unsplash again (epoch ms). The photo stays usable after it. */
  refreshAt: number;
}

/** Keeps the Worker alive until `work` ends, without delaying the response. */
type WaitUntil = (work: Promise<unknown>) => void;

let memory: StoredPhoto | undefined;
let refreshLockedUntil = 0;

/**
 * The photo of the day, behind every page. An outdated one is still returned
 * at once and replaced in the background, so no visitor waits for Unsplash;
 * only when there is none at all does the page wait, a second at most.
 * Degrades to `null` (no `UNSPLASH_ACCESS_KEY`, network error, rate limit)
 * rather than breaking the page — a background image is a decoration,
 * never load-bearing.
 */
export async function getHeroBackgroundPhoto(
  env: ServerEnv,
  waitUntil: WaitUntil,
): Promise<HeroBackgroundPhoto | null> {
  if (!env.UNSPLASH_ACCESS_KEY) return null;

  memory ??= await readStored(env);
  if (memory && Date.now() < memory.refreshAt) return memory.photo;

  if (memory?.photo) {
    if (Date.now() >= refreshLockedUntil) {
      refreshLockedUntil = Date.now() + REFRESH_LOCK_MS;
      waitUntil(refresh(env, waitUntil));
    }
    return memory.photo;
  }

  // Handed to `waitUntil` too: past the timeout, the photo still gets stored
  // for the next page.
  const first = refresh(env, waitUntil);
  waitUntil(first);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), FIRST_PHOTO_TIMEOUT_MS);
  });
  const photo = await Promise.race([first, timeout]);
  clearTimeout(timer);
  return photo;
}

async function readStored(env: ServerEnv): Promise<StoredPhoto | undefined> {
  try {
    return (await env.HERO_BACKGROUND_KV?.get<StoredPhoto>(KV_KEY, "json")) ?? undefined;
  } catch (error) {
    console.error("[unsplash] reading the stored photo failed:", error);
    // Not `undefined`, which would send every cold isolate to Unsplash for
    // as long as KV is down.
    return { photo: null, refreshAt: Date.now() + RETRY_AFTER_FAILURE_MS };
  }
}

/** Never rejects. */
async function refresh(env: ServerEnv, waitUntil: WaitUntil): Promise<HeroBackgroundPhoto | null> {
  // Another isolate may have done it since this one last read the store.
  const stored = await readStored(env);
  if (stored && Date.now() < stored.refreshAt) {
    // `memory`'s photo, if any, is better than a stored failure.
    memory = { photo: stored.photo ?? memory?.photo ?? null, refreshAt: stored.refreshAt };
    return memory.photo;
  }

  const fresh = await fetchHeroBackgroundPhoto(env, waitUntil);
  memory = fresh
    ? { photo: fresh, refreshAt: Date.now() + PHOTO_TTL_MS }
    : {
        photo: stored?.photo ?? memory?.photo ?? null,
        refreshAt: Date.now() + RETRY_AFTER_FAILURE_MS,
      };
  const { photo } = memory;
  // Not awaited: the page has its photo, storing it is for the others.
  waitUntil(writeStored(env, memory));
  return photo;
}

async function writeStored(env: ServerEnv, value: StoredPhoto): Promise<void> {
  try {
    await env.HERO_BACKGROUND_KV?.put(KV_KEY, JSON.stringify(value));
  } catch (error) {
    console.error("[unsplash] storing the photo failed:", error);
  }
}

async function fetchHeroBackgroundPhoto(
  env: ServerEnv,
  waitUntil: WaitUntil,
): Promise<HeroBackgroundPhoto | null> {
  const accessKey = env.UNSPLASH_ACCESS_KEY;
  if (!accessKey) return null;

  const photo = await safeFetch<UnsplashRandomPhotoResponse>(
    `${UNSPLASH_API}/photos/random?query=${encodeURIComponent(HERO_QUERY)}&orientation=landscape`,
    { headers: { Authorization: `Client-ID ${accessKey}` } },
  );
  if (!photo) return null;

  // Required by Unsplash's API guidelines whenever a photo is actually
  // displayed, not just fetched — a tracking ping, not awaited, so a
  // slow/failed call never delays the page.
  waitUntil(fetch(`${photo.links.download_location}&client_id=${accessKey}`).catch(() => {}));

  // utm params per Unsplash's attribution guidelines, on both the photo
  // and the photographer link.
  const utm = "utm_source=tuxery&utm_medium=referral";
  return {
    imageUrl: photo.urls.regular,
    photoUrl: `${photo.links.html}?${utm}`,
    photographerName: photo.user.name,
    photographerUrl: `${photo.user.links.html}?${utm}`,
  };
}
