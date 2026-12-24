import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerEnv } from "~/server-env";

const HOUR = 60 * 60 * 1000;
const START = new Date("2026-12-24T12:00:00Z").getTime();

const stored = (name: string) => ({
  imageUrl: `https://images.unsplash.com/${name}`,
  photoUrl: `https://unsplash.com/photos/${name}`,
  photographerName: name,
  photographerUrl: `https://unsplash.com/@${name}`,
});

const apiPhoto = (name: string) => ({
  urls: { regular: `https://images.unsplash.com/${name}` },
  links: {
    html: `https://unsplash.com/photos/${name}`,
    download_location: `https://api.unsplash.com/photos/${name}/download?ixid=1`,
  },
  user: { name, links: { html: `https://unsplash.com/@${name}` } },
});

function fakeKv(initial?: unknown) {
  const store = new Map<string, string>();
  if (initial) store.set("hero-background", JSON.stringify(initial));
  return {
    get: vi.fn<(key: string) => Promise<unknown>>(async (key) =>
      JSON.parse(store.get(key) ?? "null"),
    ),
    put: vi.fn<(key: string, value: string) => Promise<void>>(
      async (key, value) => void store.set(key, value),
    ),
    value: () => JSON.parse(store.get("hero-background") ?? "null"),
  };
}

const envWith = (kv?: ReturnType<typeof fakeKv>) =>
  ({ UNSPLASH_ACCESS_KEY: "key", HERO_BACKGROUND_KV: kv }) as unknown as ServerEnv;

/** A new isolate: the module's memory starts empty. */
async function isolate() {
  vi.resetModules();
  const { getHeroBackgroundPhoto } = await import("~/unsplash");
  const pending: Promise<unknown>[] = [];
  return {
    get: (env: ServerEnv) => getHeroBackgroundPhoto(env, (work) => void pending.push(work)),
    /** Waits for the background work, and for what that work started itself. */
    settle: async function settle(): Promise<void> {
      if (pending.length === 0) return;
      await Promise.all(pending.splice(0));
      await settle();
    },
  };
}

/** One page served by a new isolate, background work included: its photographer. */
async function visitColdIsolate(kv: ReturnType<typeof fakeKv>) {
  const { get, settle } = await isolate();
  const photo = await get(envWith(kv));
  await settle();
  return photo?.photographerName;
}

const fetchMock = vi.fn<(url: string | URL | Request) => Promise<Response>>();
const randomCalls = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes("/photos/random")).length;
const answer = (name: string) =>
  fetchMock.mockImplementation(async () => Response.json(apiPhoto(name)));
const refuse = () =>
  fetchMock.mockImplementation(async () => new Response("Rate Limit Exceeded", { status: 403 }));

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getHeroBackgroundPhoto", () => {
  it("asks Unsplash once for every isolate", async () => {
    answer("a");
    const kv = fakeKv();
    expect(await visitColdIsolate(kv)).toBe("a");
    expect(await visitColdIsolate(kv)).toBe("a");
    expect(await visitColdIsolate(kv)).toBe("a");
    expect(randomCalls()).toBe(1);
  });

  it("returns an outdated photo without waiting, and replaces it in the background", async () => {
    const response = Promise.withResolvers<Response>();
    fetchMock.mockImplementationOnce(() => response.promise);
    fetchMock.mockImplementation(async () => new Response());
    const kv = fakeKv({ photo: stored("old"), refreshAt: START - 1 });
    const { get, settle } = await isolate();

    expect((await get(envWith(kv)))?.photographerName).toBe("old");
    expect((await get(envWith(kv)))?.photographerName).toBe("old");
    await vi.advanceTimersByTimeAsync(0);
    expect(randomCalls()).toBe(1);

    response.resolve(Response.json(apiPhoto("new")));
    await settle();
    expect((await get(envWith(kv)))?.photographerName).toBe("new");
    expect(kv.value()).toMatchObject({
      photo: { photographerName: "new" },
      refreshAt: START + 24 * HOUR,
    });
    expect(randomCalls()).toBe(1);
  });

  it("keeps the last photo when Unsplash refuses, and tells every isolate to wait", async () => {
    refuse();
    const kv = fakeKv({ photo: stored("old"), refreshAt: START - 1 });
    expect(await visitColdIsolate(kv)).toBe("old");
    expect(await visitColdIsolate(kv)).toBe("old");
    expect(await visitColdIsolate(kv)).toBe("old");
    expect(randomCalls()).toBe(1);
    expect(kv.value()).toEqual({ photo: stored("old"), refreshAt: START + HOUR / 2 });
  });

  it("gives up on a slow first photo after a second, but still stores it", async () => {
    const response = Promise.withResolvers<Response>();
    fetchMock.mockImplementationOnce(() => response.promise);
    fetchMock.mockImplementation(async () => new Response());
    const kv = fakeKv();
    const { get, settle } = await isolate();

    const photo = get(envWith(kv));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await photo).toBeNull();

    response.resolve(Response.json(apiPhoto("late")));
    await settle();
    expect(kv.value().photo.photographerName).toBe("late");
  });

  it("doesn't turn to Unsplash when KV is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const kv = fakeKv();
    kv.get.mockRejectedValue(new Error("KV down"));
    const { get } = await isolate();
    expect(await get(envWith(kv))).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("works from memory without KV (pnpm dev), and does nothing without a key", async () => {
    answer("a");
    const { get } = await isolate();
    expect(await get({})).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    await get(envWith());
    expect((await get(envWith()))?.photographerName).toBe("a");
    expect(randomCalls()).toBe(1);
  });
});
