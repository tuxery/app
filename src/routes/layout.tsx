import {
  $,
  component$,
  isBrowser,
  Slot,
  sync$,
  useOnDocument,
  useSignal,
  useTask$,
} from "@qwik.dev/core";
import { routeLoader$, useLocation, useNavigate, type RequestHandler } from "@qwik.dev/router";
import { AbortMessage, ServerError } from "@qwik.dev/router/middleware/request-handler";
import { LuCloudOff, LuLayoutGrid, LuMenu, LuSettings, LuUserCheck } from "@qwikest/icons/lucide";
import { useProvideAccount } from "~/account";
import { accountsConfig } from "~/accounts/config";
import { getStats, isCatalogAvailable } from "~/catalog";
import { EMPTY_STATS } from "~/catalog-types";
import {
  CATALOG_UNAVAILABLE_KEY,
  isCatalogUnavailable,
  markRequestStart,
  needsCatalog,
} from "~/catalog-status";
import { Footer } from "~/components/footer/footer";
import { HoverTipHost } from "~/components/hover-tip/hover-tip";
import { Logo } from "~/components/logo/logo";
import { SearchBox } from "~/components/search-box/search-box";
import { OS_LOGOS } from "~/data/logos";
import { docsDoorOf, GUIDES_HREF } from "~/docs-nav";
import { TuxeryLogo } from "~/components/tuxery-logo/tuxery-logo";
import { Wordmark } from "~/components/wordmark/wordmark";
import { findOsEntry } from "~/os-catalog";
import { resolveServerEnv } from "~/server-env";
import { CANONICAL_ORIGIN, robotsHeader } from "~/seo";
import { useProvideSettings } from "~/settings";
import { getHeroBackgroundPhoto } from "~/unsplash";

// `www.tuxery.store` served every page a second time, which crawlers fetched
// twice and the edge cached twice (Workers Logs, 2026-10-19): send it to the
// bare host, before anything else runs (no catalog check, no render).
// Pull-request Previews, and the site itself during the private beta, are
// kept out of search engines (see `robotsHeader`).
//
// An exception thrown further down (a handler, a loader, the render before
// it starts sending) becomes a 500 `error()`, which Qwik Router answers
// with routes/error.tsx inside this layout; left as it is, it would get the
// router's bare error page. Redirects, rewrites and errors the app throws
// itself go through untouched.
export const onRequest: RequestHandler = async ({
  url,
  redirect,
  headers,
  sharedMap,
  next,
  error,
}) => {
  if (url.hostname.startsWith("www.")) {
    throw redirect(301, `${CANONICAL_ORIGIN}${url.pathname}${url.search}`);
  }
  markRequestStart(sharedMap);
  const robots = robotsHeader(url.hostname);
  if (robots) headers.set("X-Robots-Tag", robots);
  try {
    await next();
  } catch (thrown) {
    if (thrown instanceof AbortMessage || thrown instanceof ServerError) throw thrown;
    console.error("[layout] request failed:", thrown);
    throw error(500, "Internal Server Error");
  }
};

// Every page is the same for every visitor (nothing reads cookies or
// per-user headers server-side; settings live client-side), so it can be
// shared from Cloudflare's edge: `entry.cloudflare-pages.tsx` `cache.put`s
// any 200 or 404 GET response carrying a Cache-Control like this one, into
// a cache named after the build (`~/edge-cache`). Without it, the only cache
// in front of Turso was `~/catalog`'s per-isolate `cachedListing`, which a
// cold isolate (most requests in production) never hits. An hour at the
// edge, since data only changes when catalog republishes (a deploy starts
// from an empty cache); a minute in the browser, so a visitor sees a
// republish soon. Covers SSR HTML and the per-loader `q-loader-*.json`
// requests of client-side navigation (both GET — a Cache-Control set here
// takes precedence over Qwik Router v2's per-loader `private, no-cache`
// default); `server$` calls are POST and never cached.
//
// Unless the catalog database is down: then nothing is cached (an empty
// page cached at the edge would outlive a seconds-long outage by up to ten
// minutes, more with stale-while-revalidate), pages that need the catalog
// answer 503, and `useCatalogUnavailable` tells the layout to show the
// outage message. Decided here, before any page loader runs, so they all
// see the same verdict (`~/catalog-status`).
export const onGet: RequestHandler = async ({ cacheControl, platform, sharedMap, status, url }) => {
  if (!(await isCatalogAvailable(resolveServerEnv(platform)))) {
    sharedMap.set(CATALOG_UNAVAILABLE_KEY, true);
    cacheControl({ noStore: true });
    if (needsCatalog(url.pathname)) status(503);
    return;
  }
  cacheControl({ public: true, maxAge: 60, sMaxAge: 3600, staleWhileRevalidate: 86400 });
};

export const useCatalogUnavailable = routeLoader$(({ sharedMap }) =>
  isCatalogUnavailable(sharedMap),
);

// Defined at the layout level (not routes/index.tsx) so every page gets the
// background, not just the homepage. The footer reuses it for the photo
// credit without a second fetch: Qwik Router resolves one loader instance
// per request however many components call it.
export const useHeroBackground = routeLoader$(async (requestEvent) => {
  // No `platform.ctx` in `pnpm dev`: background work just runs on there.
  const ctx = requestEvent.platform?.ctx;
  return getHeroBackgroundPhoto(resolveServerEnv(requestEvent.platform), (work) =>
    ctx?.waitUntil(work),
  );
});

// The footer's "Catalog · Sources" versions (`~/build-info`). Skipped, not
// queried, once the layout has already declared the catalog unavailable.
export const useCatalogStats = routeLoader$((requestEvent) =>
  isCatalogUnavailable(requestEvent.sharedMap)
    ? EMPTY_STATS
    : getStats(resolveServerEnv(requestEvent.platform)),
);

// Whether this site has accounts (`~/accounts/config`): the same answer for
// every visitor, so it can sit in the cached page. Who is signed in can't:
// the browser finds that out itself (`~/account`).
export const useAccountsEnabled = routeLoader$(
  ({ platform, url }) => accountsConfig(resolveServerEnv(platform), url) !== null,
);

// Two doors into the same /docs/ section, by intent: help using Tuxery,
// or everything about the project (status, data, legal). "Docs" alone
// undersold the second. The footer still lists every page.
const DOCS_DOORS = [
  { id: "guides", href: GUIDES_HREF, label: "Guides" },
  { id: "about", href: "/docs/", label: "About" },
] as const;

const NAV_LINKS = [
  { href: "/apps/", label: "Apps" },
  { href: "/games/", label: "Games" },
  { href: "/categories/", label: "Categories" },
];

export default component$(() => {
  const settings = useProvideSettings();
  const account = useProvideAccount(settings, useAccountsEnabled().value);
  // The first photo, kept for the whole visit: the loader runs again on every
  // client-side navigation, so the background could swap from one page to
  // the next when the photo of the day changes.
  const bg = useSignal(useHeroBackground().value).value;
  const navigate = useNavigate();

  // Client-side navigation for every internal link, not just `<Link>`s: the
  // site's links are plain `<a href>` (header, footer, cards, docs, MDX), and
  // a plain link reloads the whole page — everything known only in the
  // browser (theme, OS, the background) is then rebuilt from its default,
  // which is what flashed on every page (2026-10-16, tuxery.store). The
  // first handler is synchronous because only a synchronous one can still
  // cancel the browser's own navigation (`<Link>` does the same); it leaves
  // the target on the event for the second one, which navigates. Skipped:
  // modified or non-primary clicks, another target, downloads, other
  // origins, files (a path with an extension), a hash on the same page, a
  // `data-reload` link, and anything already handled (a `<Link>`).
  useOnDocument(
    "click",
    sync$((event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (!anchor) return;
      if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      if (anchor.hasAttribute("data-reload")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (/\.[a-z0-9]+$/i.test(url.pathname)) return;
      if (
        url.hash &&
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      )
        return;
      event.preventDefault();
      (event as MouseEvent & { tuxeryNavigateTo?: string }).tuxeryNavigateTo = url.href;
    }),
  );
  useOnDocument(
    "click",
    $((event: MouseEvent) => {
      const href = (event as MouseEvent & { tuxeryNavigateTo?: string }).tuxeryNavigateTo;
      if (href) return navigate(href);
    }),
  );
  const location = useLocation();
  const docsDoor = docsDoorOf(location.url.pathname);

  // A client-side navigation keeps focus where the click left it, and
  // daisyUI's dropdowns (the mobile menu) stay open as long as they hold
  // it: let it go on every new page, as a full page load did.
  useTask$(({ track }) => {
    track(() => location.url.pathname + location.url.search);
    if (isBrowser) (document.activeElement as HTMLElement | null)?.blur?.();
  });
  const catalogUnavailable = useCatalogUnavailable().value;
  const osEntry = findOsEntry(settings.osId.value);

  return (
    <>
      <header class="navbar glass-card rounded-none! overflow-visible! h-16 px-4 md:px-6 sticky! top-0 z-40">
        <div class="navbar-start gap-1">
          <div class="dropdown lg:hidden">
            <button type="button" class="btn btn-ghost btn-square" aria-label="Menu">
              <LuMenu class="text-lg" />
            </button>
            <ul
              tabIndex={0}
              role="menu"
              class="menu dropdown-content bg-base-100 rounded-box z-50 mt-3 w-48 p-2 shadow-lg border border-base-300"
            >
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
              {/* The header's own Guides/About buttons are hidden below `sm`. */}
              {DOCS_DOORS.map((door) => (
                <li key={door.id} class="sm:hidden">
                  <a href={door.href}>{door.label}</a>
                </li>
              ))}
            </ul>
          </div>

          <a href="/" class="btn btn-ghost text-xl px-2">
            <span class="flex items-center gap-2">
              <TuxeryLogo size={24} cutoutColor="var(--color-base-100)" />
              {/* The second line needs room: none at lg (like the Beta badge
                  next to it), and under 392px wide the badge would run into
                  the settings button. The homepage and the footer say the
                  same thing there. */}
              <Wordmark descriptorClass="max-[24.5rem]:hidden lg:hidden xl:inline" />
            </span>
          </a>
          {/* Hidden at lg only, where the nav links and the search box already
              fill the bar; the footer links to /feedback/ too. */}
          <a
            href={`/feedback/?from=${encodeURIComponent(location.url.pathname)}`}
            class="badge badge-sm badge-soft badge-primary hover:badge-outline lg:hidden xl:inline-flex"
            title="Tuxery is still in private beta. Tell us what you think."
          >
            Beta
          </a>

          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} class="btn btn-ghost hidden lg:inline-flex">
              {link.label === "Categories" && <LuLayoutGrid class="text-base" />}
              {link.label}
            </a>
          ))}
        </div>

        <div class="navbar-center hidden sm:flex">
          <SearchBox small class="w-full max-w-xs" label="Search Tuxery" placeholder="Search…" />
        </div>

        <div class="navbar-end gap-1">
          {!settings.hydrated.value ? (
            // Until the stored OS is read: the button's place, nothing in it,
            // so neither "Choose your system" nor its aura flashes first.
            <span
              aria-hidden="true"
              class="btn btn-soft invisible hidden sm:inline-flex min-w-28"
            />
          ) : osEntry ? (
            <a href="/settings/?tab=os" class="btn btn-soft hidden sm:inline-flex gap-2">
              <Logo slug={OS_LOGOS[osEntry.id]} class="w-4 h-4" />
              {osEntry.label}
            </a>
          ) : (
            <div class="aura aura-sm aura-rainbow hidden sm:inline-block">
              <a href="/settings/?tab=os" class="btn btn-soft btn-primary">
                Choose your system
              </a>
            </div>
          )}
          {DOCS_DOORS.map((door) => (
            <a
              key={door.id}
              href={door.href}
              class={["btn btn-ghost hidden sm:inline-flex", docsDoor === door.id && "btn-active"]}
              aria-current={docsDoor === door.id ? "true" : undefined}
            >
              {door.label}
            </a>
          ))}
          <a href="/settings" class="btn btn-ghost btn-square" aria-label="Settings">
            <LuSettings class="text-lg" />
          </a>
          {/* Nothing about accounts until someone is signed in: nearly nobody
              needs one. Signing in is offered on /settings/ (`AccountLine`). */}
          {account.signedIn.value && (
            <a
              href="/account/"
              class="btn btn-ghost btn-square text-primary"
              aria-label="Your account"
            >
              <LuUserCheck class="text-lg" />
            </a>
          )}
        </div>
      </header>

      {bg && (
        // One element, rendered here as a sibling of <main> (not inside
        // it: <main>'s max-w-6xl would cap the photo to the content
        // column) and `position: fixed`, so it covers the whole viewport
        // behind every route and stays put while the page scrolls.
        // The photo itself, slightly blurred, as a texture behind the whole
        // page — no gradient, no overlay; opacity and blending per theme in
        // global.css (`.page-photo`). Pushed past the viewport edges
        // (-inset-8) so the blur doesn't fade them to a lighter rim.
        <div
          class="page-photo fixed -inset-8 -z-10"
          style={{
            backgroundImage: `url(${bg.imageUrl})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
      )}

      <main class="max-w-6xl mx-auto px-4 md:px-6 py-10 md:py-14 min-h-[60vh]">
        {catalogUnavailable && (
          <div class="alert alert-warning mb-8">
            <LuCloudOff class="text-xl shrink-0" />
            <div>
              <p class="font-semibold">The catalog is temporarily unavailable.</p>
              <p class="text-sm">
                Apps and games can't be loaded right now. Please try again in a few minutes.
              </p>
            </div>
          </div>
        )}
        <Slot />
      </main>

      <Footer photo={bg} />
      <HoverTipHost />
    </>
  );
});
