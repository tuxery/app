import { $, component$, useSignal, useStore, useVisibleTask$ } from "@qwik.dev/core";
import { routeLoader$, useLocation } from "@qwik.dev/router";
import type { DocumentHead } from "@qwik.dev/router";
import { unique } from "helpers4/array";
import {
  LuAlertTriangle,
  LuBadgeCheck,
  LuBookOpen,
  LuBug,
  LuCheck,
  LuCode,
  LuFlag,
  LuGlobe,
  LuHeart,
  LuHelpCircle,
  LuImage,
  LuInfo,
  LuLanguages,
  LuMail,
  LuPackage,
  LuPencil,
  LuUsers,
  LuWallet,
} from "@qwikest/icons/lucide";
import {
  compactCount,
  confidenceNotes,
  formatReleaseDate,
  releaseActivity,
  releaseAge,
  storePicks,
} from "~/app-facts";
import { accessibilityHints } from "~/accessibility-hints";
import { deviceBadges } from "~/device-support";
import { architectures, flatpakRuntimes, installedSizes } from "~/technical-details";
import { brandBorderAttributes, brandBorders } from "~/brand-colors";
import { classifyLicense, licenseInfoHref } from "~/license";
import { appCostNotes } from "~/cost-notes";
import { isCatalogUnavailable, queryFailedDuringRequest } from "~/catalog-status";
import { useCatalogUnavailable } from "~/routes/layout";
import { labelledIssuesUrl } from "~/contribute-links";
import { dataIssues, FIX_TOPICS, type FixField } from "~/data-issues";
import { feedbackUrl } from "~/feedback";
import { goodToKnow } from "~/good-to-know";
import {
  installWays,
  mainAction,
  needsSetup,
  recommendationFor,
  waysForSystem,
} from "~/install-ways";
import { projectLinks, type ProjectLinkType } from "~/project-links";
import { httpUrl } from "~/safe-url";
import { sandboxSummary } from "~/sandbox";
import { screenshotCredit } from "~/screenshot-credit";
import { sparkline } from "~/sparkline";
import { getAppById, getAppIdAlias, getAppsByCategory, getAppsByIds, getStats } from "~/catalog";
import { resolveServerEnv } from "~/server-env";
import { canonicalUrl, pageImageMeta, socialImageFor } from "~/seo";
import { jsonLdScript, softwareApplication } from "~/structured-data";
import {
  ALL_SOURCE_GROUPS,
  formatBytes,
  formatSourceLabel,
  ageRatingTip,
  appAgeBracket,
  availableViaLabels,
  formatAgeBracket,
  isInstallSource,
  isVerifiedPackage,
  provenanceInfo,
  SOURCE_GROUP_MEMBERS,
  SOURCE_LABELS,
  summarizeRatingsBySource,
  type AppSummary,
  type CatalogApp,
  type Companion,
  type CompanionKind,
  type Relation,
  type SourcedPackage,
} from "~/catalog-types";
import {
  buildPath,
  defaultSelection,
  editionsOf,
  buildFacts,
  hasBuild,
  movedProductPath,
  packagesOf,
  parseBuildPath,
  selectionLabel,
  versionsByEdition,
  type BuildSelection,
} from "~/product-builds";
import { AppCardLink } from "~/components/app-card/app-card";
import { CategoryIcon } from "~/components/category-icon/category-icon";
import { categoryPageHref, categoryTrail } from "~/categories";
import { HorizontalScroller } from "~/components/horizontal-scroller/horizontal-scroller";
import { InstallAssistant, type AssistantState } from "~/components/product/install-assistant";
import { InstallButtons } from "~/components/product/install-buttons";
import { InstallTable } from "~/components/product/install-table";
import {
  ProductGallery,
  ScreenshotCreditLine,
  ScreenshotViewer,
} from "~/components/product/product-gallery";
import { UnifiedRating } from "~/components/unified-rating/unified-rating";
import { pageAttribution } from "~/install-methods";
import { findOsEntry } from "~/os-catalog";
import { useSettings } from "~/settings";

/** The id as written in the path; one that isn't valid percent-encoding is looked up as is (and not found) rather than thrown on. */
function decodeAppId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export const useApp = routeLoader$(async (requestEvent): Promise<CatalogApp | null> => {
  const id = decodeAppId(requestEvent.params.id ?? "");
  const app = await getAppById(resolveServerEnv(requestEvent.platform), id);
  if (app) return app;
  // During an outage the layout already answered 503: missing here means
  // "couldn't load", not "doesn't exist". Same when the lookup itself
  // failed after the layout's check passed.
  if (isCatalogUnavailable(requestEvent.sharedMap)) return null;
  if (!queryFailedDuringRequest(requestEvent.sharedMap)) {
    // An id that changed (a merge, a rename, a Snap or Flatpak joining the
    // group) answers with a permanent redirect to the current one, kept by
    // the edge cache like a page. Browsers keep it a minute only: should
    // the old id come back as an app of its own, they ask again.
    const target = await getAppIdAlias(resolveServerEnv(requestEvent.platform), id);
    if (target) {
      const redirect = requestEvent.redirect(
        301,
        movedProductPath(target, requestEvent.params.build ?? ""),
      );
      requestEvent.cacheControl({ public: true, maxAge: 60, sMaxAge: 3600 });
      throw redirect;
    }
  }
  if (queryFailedDuringRequest(requestEvent.sharedMap)) {
    requestEvent.cacheControl({ noStore: true });
    requestEvent.status(503);
    return null;
  }
  requestEvent.status(404);
  return null;
});

/**
 * Cards for the product's related apps (its catalog relations, by id) and
 * a "similar apps" row: the most popular apps of the same category, from
 * the list catalog precomputes per category — no live query. None for
 * "To Classify", which isn't a real category.
 */
export const useRelatedApps = routeLoader$(async (requestEvent) => {
  const app = await requestEvent.resolveValue(useApp);
  if (!app) return { related: [] as AppSummary[], similar: [] as AppSummary[] };
  const env = resolveServerEnv(requestEvent.platform);
  const relatedIds = unique((app.relations ?? []).map((relation) => relation.app.id));
  const [related, inCategory] = await Promise.all([
    relatedIds.length > 0 ? getAppsByIds(env, relatedIds) : Promise.resolve([]),
    app.category && app.category !== "To Classify"
      ? getAppsByCategory(env, app.category, 24)
      : Promise.resolve([]),
  ]);
  const similar = inCategory
    .filter((other) => other.id !== app.id && !relatedIds.includes(other.id))
    .slice(0, 12);
  return { related, similar };
});

/**
 * The edition/version combination the path names (`/app/firefox/esr/beta/`,
 * see `parseBuildPath`). A path naming no combination this product has —
 * a stale link, a typo — redirects to the product's own page.
 */
export const useBuildSelection = routeLoader$(async (requestEvent): Promise<BuildSelection> => {
  const app = await requestEvent.resolveValue(useApp);
  const parsed = parseBuildPath((requestEvent.params.build ?? "").split("/"));
  if (!app) return parsed ?? {};
  // `/app/<id>/` shows the product's default combination, which isn't
  // Standard · Stable for a product published only as a nightly or git
  // build (`defaultSelection`) — redirecting it to itself looped.
  const selection =
    parsed && !parsed.track && !parsed.risk ? defaultSelection(app.packages) : parsed;
  if (!selection || !hasBuild(app.packages, selection)) {
    throw requestEvent.redirect(302, buildPath(app.id, {}));
  }
  return selection;
});

export const useDetailStats = routeLoader$(async (requestEvent) =>
  getStats(resolveServerEnv(requestEvent.platform)),
);

/** Size of the installs sparkline in the details. */
const CHART = { width: 160, height: 32 };

const RELATION_LABELS: Record<`${Relation["type"]}:${Relation["direction"]}`, string> = {
  "forkOf:outgoing": "Fork of",
  "forkOf:incoming": "Forks",
  "replaces:outgoing": "Replaces",
  "replaces:incoming": "Replaced by",
  "wrapperOf:outgoing": "Unofficial client for",
  "wrapperOf:incoming": "Unofficial clients",
  "partOf:outgoing": "Part of",
  "partOf:incoming": "Components",
  "toolFor:outgoing": "Tool for",
  "toolFor:incoming": "Tools",
};

/** A product's relations grouped under one label each ("Fork of", "Forks", ...), in `RELATION_LABELS` order. */
function groupRelations(relations: Relation[]): [string, Relation["app"][]][] {
  const byLabel = new Map<string, Relation["app"][]>();
  for (const relation of relations) {
    const label = RELATION_LABELS[`${relation.type}:${relation.direction}`];
    byLabel.set(label, [...(byLabel.get(label) ?? []), relation.app]);
  }
  return Object.values(RELATION_LABELS)
    .filter((label) => byLabel.has(label))
    .map((label) => [label, byLabel.get(label) ?? []]);
}

const COMPANION_KIND_LABELS: Record<CompanionKind, string> = {
  component: "Components",
  extension: "Extensions",
  plugin: "Plugins",
  theme: "Themes",
  localization: "Language packs",
  data: "Data packs",
  "native-host": "Helpers for browser extensions",
  config: "Configuration",
};

/** A product's companions grouped by kind, in `COMPANION_KIND_LABELS` order. */
function groupCompanions(companions: Companion[]): [CompanionKind, Companion[]][] {
  return (Object.keys(COMPANION_KIND_LABELS) as CompanionKind[])
    .map((kind): [CompanionKind, Companion[]] => [
      kind,
      companions.filter((companion) => companion.kind === kind),
    ])
    .filter(([, list]) => list.length > 0);
}

/** A web address as people say it: no scheme, no `www.`, no trailing slash. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const LINK_ICONS: Record<ProjectLinkType, typeof LuGlobe> = {
  bugtracker: LuBug,
  "vcs-browser": LuCode,
  contribute: LuUsers,
  translate: LuLanguages,
  donation: LuHeart,
  help: LuBookOpen,
  faq: LuHelpCircle,
  contact: LuMail,
};

/** Related apps shown under each label before "Show more". */
const RELATED_SHOWN = 4;

type TabId = "overview" | "install" | "addons" | "links";

const SECTION_TITLE = "text-xl font-bold mb-3";
const LINK_TILE =
  "flex items-center gap-3 rounded-box border border-base-300 bg-base-100 p-3.5 min-h-[4.5rem] hover:border-base-content/40";
const LINK_TILE_ICON =
  "size-10 shrink-0 rounded-field bg-base-200 grid place-items-center text-primary text-xl";

export default component$(() => {
  const location = useLocation();
  const relatedApps = useRelatedApps();
  const catalogUnavailable = useCatalogUnavailable().value;
  const app = useApp();
  const buildSelection = useBuildSelection();
  const stats = useDetailStats();
  const settings = useSettings();
  const a = app.value;

  const heroRef = useSignal<HTMLElement>();
  const showStickyBar = useSignal(false);
  const tab = useSignal<TabId>("overview");
  const tabsRef = useSignal<HTMLElement>();
  const viewer = useSignal<number | undefined>();
  const assistant = useStore<AssistantState>({
    open: false,
    step: "first",
    askOs: false,
    track: buildSelection.value.track,
    risk: buildSelection.value.risk,
    wayId: undefined,
  });

  useVisibleTask$(({ cleanup }) => {
    const el = heroRef.value;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => (showStickyBar.value = !entry.isIntersecting),
      {
        rootMargin: "-64px 0px 0px 0px",
      },
    );
    observer.observe(el);
    cleanup(() => observer.disconnect());
  });

  const showTab = $((id: TabId) => {
    tab.value = id;
    tabsRef.value?.scrollIntoView({ block: "start" });
  });

  if (!a) {
    return (
      <div class="text-center py-24">
        <h1 class="text-2xl font-bold mb-2">
          {catalogUnavailable ? "This app can't be loaded right now" : "App not found"}
        </h1>
        <p class="text-base-content/70 mb-4">
          {catalogUnavailable
            ? "Tuxery can't reach its catalog at the moment. Please try again in a few minutes."
            : "There's no app at this address. It may have been renamed, or merged with another one."}
        </p>
        <a href="/" class="link link-primary">
          Back to search
        </a>
      </div>
    );
  }

  const isGame = a.contentType === "game";
  // From the full package list: a developer-verified listing doesn't stop
  // being verified because the page shows another edition.
  const hasVerifiedPackage = a.packages.some(isVerifiedPackage);

  // The edition/version combination this page shows (its path, see
  // `useBuildSelection`). Install options and version-specific facts
  // (rating, size, changelog) are that combination's own; descriptive
  // content (description, screenshots, developer, ...) stays the
  // product's.
  const selection = buildSelection.value;
  const isDefaultBuild = !selection.track && !selection.risk;
  const selectedPackages = packagesOf(a.packages, selection);
  // Release date and install counts belong to the default build (they
  // come from its AppStream metadata and Flathub listing): shown for that
  // combination only, never borrowed by an edition or version they don't
  // describe.
  const facts = isDefaultBuild
    ? {
        rating: a.rating,
        approxSizeBytes: a.approxSizeBytes,
        changelog: a.changelog,
        lastUpdated: a.lastUpdated,
        releases: a.releases,
        installsTotal: a.installsTotal,
        installsLast7Days: a.installsLast7Days,
        installsLastMonth: a.installsLastMonth,
        installsDaily: a.installsDaily,
      }
    : {
        ...buildFacts(selectedPackages),
        lastUpdated: undefined,
        installsTotal: undefined,
        installsLast7Days: undefined,
        installsLastMonth: undefined,
        installsDaily: undefined,
      };
  const relationGroups = groupRelations(a.relations ?? []);
  const relatedById = new Map(relatedApps.value.related.map((card) => [card.id, card]));
  const confidence = confidenceNotes(a.dataConfidence);
  const issues = dataIssues(a);
  const sandbox = sandboxSummary(a.permissions);
  const brand = brandBorderAttributes(brandBorders(a.brandColors));
  const accessibility = accessibilityHints(a.kudos);
  const devices = deviceBadges(a.requirements);
  const officialLinks = projectLinks(a.links);
  const attribution = pageAttribution(a.packages);
  const homepage = httpUrl(a.homepage);
  // The site's own form, told which page and which detail it's about: no
  // GitHub account needed.
  const fixUrl = (field?: FixField) =>
    feedbackUrl({
      from: location.url.pathname,
      kind: "data",
      topic: field && FIX_TOPICS[field],
    });
  const screenshots = a.screenshots ?? [];
  const shotsCredit = screenshots.length
    ? screenshotCredit(a.screenshotsOrigin, a.packages)
    : undefined;
  // A game's first screenshot fills its header; an app's sits beside its
  // name, and the gallery then starts at the second one.
  const hero = screenshots.length === 0 ? "plain" : isGame ? "cine" : "shot";
  const galleryFrom = hero === "shot" ? 1 : 0;
  const hasGallery = screenshots.length > galleryFrom || Boolean(a.videos?.length);
  const picks = storePicks(a.storeCollections);
  const installSourcePackages = a.packages.filter((pkg) => isInstallSource(pkg.source));
  const availableViaAll = availableViaLabels(installSourcePackages);
  const sourceGroups = ALL_SOURCE_GROUPS.filter((group) =>
    installSourcePackages.some((pkg) => SOURCE_GROUP_MEMBERS[group]?.includes(pkg.source)),
  );
  const installed = installedSizes(
    sourceGroups.map((group): [string, SourcedPackage[]] => [
      group,
      installSourcePackages.filter((pkg) => SOURCE_GROUP_MEMBERS[group]?.includes(pkg.source)),
    ]),
  );
  const archs = architectures(installSourcePackages);
  const runtimes = flatpakRuntimes(installSourcePackages);
  // The catalog's verdict when the dataset has one, else the same classifier.
  const licenseKind = a.licenseKind ?? classifyLicense(a.license);
  const ageBracket = appAgeBracket(a);
  const licenseHref = licenseInfoHref(a.license, a.licenseSpdx, licenseKind);
  // The license by name when it's one short id ("MPL-2.0"), not a long
  // expression. The SPDX form first: "GPL-3.0-only" says what "GPL-3.0"
  // leaves open.
  const shortLicense = a.licenseSpdx ?? a.license;
  const licenseShortName =
    shortLicense && shortLicense.length <= 24 && !/\s/.test(shortLicense)
      ? shortLicense
      : undefined;
  const installsChart = sparkline(facts.installsDaily, CHART, "Flathub installs");
  const latestRelease = releaseAge(facts.lastUpdated, new Date());
  const activity = releaseActivity(facts.lastUpdated, facts.releases, new Date());
  const ratingPackages = isDefaultBuild ? a.packages : selectedPackages;
  const editions = editionsOf(a.packages);
  const versions = versionsByEdition(a.packages);
  const hasWhich = editions.length > 1 || Object.values(versions).some((list) => list.length > 1);

  // The ways to install the combination shown, for the visitor's system.
  const selectedOs = findOsEntry(settings.osId.value);
  const ways = installWays(selectedPackages, a.homepage);
  const forSystem = waysForSystem(ways, settings.installGroups.value, selectedOs);
  const best = forSystem.best ?? forSystem.elsewhere[0];
  const recommendation = forSystem.best
    ? recommendationFor(forSystem.here, selectedOs, a.packages)
    : undefined;
  const action = best ? mainAction(best) : undefined;
  // A setup the main button's source may still need, once: said next to it.
  const setupHint =
    best && action?.kind !== "steps" && needsSetup(best, settings.installGroups.value, selectedOs)
      ? best.label
      : undefined;
  const canChoose = ways.length > 1 || hasWhich;
  // Under the buttons: where the main one gets it from, and why that one.
  const underButtons = best
    ? [
        recommendation && best.label === selectedOs?.label
          ? `From ${best.label} itself`
          : best.label,
        recommendation
          ? best.label === selectedOs?.label
            ? undefined
            : recommendation.badge.replace(/^Recommended/, "recommended")
          : !forSystem.best
            ? "made for another distribution"
            : best.crossDistro
              ? "works on every distribution"
              : undefined,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  const costs = appCostNotes({
    licenseKind,
    homepage: a.homepage,
    inAppPurchases: a.inAppPurchases,
  });
  const know = goodToKnow({
    isGame,
    developer: a.developer,
    verified: hasVerifiedPackage,
    licenseKind,
    licenseName: licenseShortName,
    activity,
    latestRelease,
    hasSandboxedWay: installWays(a.packages).some((way) => way.sandboxed),
    inAppPurchases: a.inAppPurchases,
    aiFeatures: a.aiFeatures,
  });
  const newestVersion = facts.releases?.[0]?.version;
  const tabs: [TabId, string][] = [
    ["overview", "Overview"],
    ["install", ways.length > 0 ? `All ways to install · ${ways.length}` : "All ways to install"],
    ...(a.companions?.length ? ([["addons", "Add-ons"]] as [TabId, string][]) : []),
    ["links", "Links and sources"],
  ];
  const buttons = {
    action,
    command: best?.command,
    setupHint,
    under: underButtons,
    canChoose,
    askOs: selectedOs === undefined,
    pageSelection: selection,
    assistant,
  };

  return (
    <div class="flex flex-col gap-8">
      {showStickyBar.value && (
        <div class="fixed! top-16 inset-x-0 z-30 glass-card rounded-none!">
          <div class="max-w-6xl mx-auto px-4 md:px-6 py-2 flex items-center gap-3">
            <div class="w-8 h-8 rounded-field bg-base-300 flex items-center justify-center overflow-hidden shrink-0">
              {a.iconUrl ? (
                <img
                  src={a.iconUrl}
                  alt=""
                  width={32}
                  height={32}
                  class="w-full h-full object-cover"
                />
              ) : (
                <LuPackage class="text-base text-base-content/70" />
              )}
            </div>
            <span class="font-medium truncate">{a.name}</span>
            {!isDefaultBuild && (
              <span class="badge badge-outline badge-sm shrink-0">{selectionLabel(selection)}</span>
            )}
            <div class="flex-1" />
            <InstallButtons {...buttons} compact />
          </div>
        </div>
      )}

      <section
        ref={heroRef}
        class={["product-hero -mt-10 md:-mt-14", hero === "cine" && "product-hero-cine"]}
        style={brand.style}
      >
        {hero === "cine" && (
          <img
            src={screenshots[0]}
            alt=""
            class="absolute inset-0 w-full h-full object-cover"
            fetchPriority="high"
          />
        )}
        <div
          class={[
            "product-hero-in max-w-6xl mx-auto px-4 md:px-6 grid gap-8 items-center",
            hero === "cine" ? "pt-36 md:pt-56 pb-8" : "py-6 md:py-9",
            hero === "shot" && "md:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] md:gap-10",
          ]}
        >
          <div class="min-w-0 flex flex-col gap-2.5">
            {/* Where the app sits: its type's listing, then its category's. */}
            <nav aria-label="Breadcrumb" class="breadcrumbs text-sm py-0">
              <ul>
                {categoryTrail(isGame ? "game" : undefined, a.category, a.subcategory).map(
                  (step) => (
                    <li key={step.href}>
                      <a href={step.href} class="inline-flex items-center gap-1">
                        {step.category && <CategoryIcon category={step.category} />}
                        {step.label}
                      </a>
                    </li>
                  ),
                )}
                <li aria-current="page" class="product-hero-muted opacity-80">
                  {a.name}
                </li>
              </ul>
            </nav>
            <div class="w-24 h-24 rounded-box flex items-center justify-center overflow-hidden shrink-0">
              {a.iconUrl ? (
                <img
                  src={a.iconUrl}
                  alt=""
                  width={96}
                  height={96}
                  class="w-full h-full object-contain"
                />
              ) : (
                <div class="w-full h-full bg-base-200 grid place-items-center">
                  <LuPackage class="text-5xl text-base-content/70" />
                </div>
              )}
            </div>
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 class="text-4xl md:text-6xl font-extrabold tracking-tight break-words min-w-0">
                {a.name}
              </h1>
              {!isDefaultBuild && (
                <span class="badge badge-outline badge-lg">{selectionLabel(selection)}</span>
              )}
            </div>
            <p class="text-lg md:text-xl">{a.shortDescription}</p>
            {attribution && (
              <p class="text-xs product-hero-muted">
                <a href={attribution.url} class="link" target="_blank" rel="noopener">
                  {attribution.text}
                </a>
              </p>
            )}
            <p class="text-sm flex flex-wrap items-center gap-x-2 gap-y-1">
              {a.developer ? (
                <span>
                  by{" "}
                  {homepage ? (
                    <a
                      href={homepage}
                      class="link link-hover font-semibold"
                      target="_blank"
                      rel="noopener"
                    >
                      {a.developer}
                    </a>
                  ) : (
                    <span class="font-semibold">{a.developer}</span>
                  )}
                </span>
              ) : (
                <span class="product-hero-muted">No source names the developer</span>
              )}
              {hasVerifiedPackage && (
                <a
                  href="/docs/glossary/#verified"
                  class={[
                    "inline-flex items-center gap-1 font-semibold",
                    hero === "cine" ? "text-[#8ff0c8]" : "text-success",
                  ]}
                  title={`Flathub has checked who publishes this ${isGame ? "game" : "app"}`}
                >
                  <LuBadgeCheck aria-hidden="true" />
                  Verified developer
                </a>
              )}
            </p>

            {/* A few facts in plain words; the details are in "Good to
                know" and "Details" below. */}
            <ul class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-semibold">
              {facts.rating && (
                <li>
                  <UnifiedRating
                    average={facts.rating.average}
                    count={facts.rating.count}
                    bySource={summarizeRatingsBySource(ratingPackages)}
                    focusable
                  />
                </li>
              )}
              {licenseKind !== "unknown" && (
                <li>{licenseKind === "free" ? "Free software" : "Proprietary"}</li>
              )}
              {latestRelease && <li>Updated {latestRelease}</li>}
              {picks.map((pick) => (
                <li key={pick}>{pick}</li>
              ))}
              {a.suite?.role === "component" && a.suite.mainApp && (
                <li>
                  <a href={`/app/${encodeURIComponent(a.suite.mainApp.id)}/`} class="link">
                    Part of {a.suite.mainApp.name}
                  </a>
                </li>
              )}
              {/* Always there: an unrated app says so rather than look all ages. */}
              <li>
                <a
                  href="/docs/glossary/#age-rating"
                  class="link link-hover"
                  title={ageRatingTip(a, a.packages)}
                >
                  {formatAgeBracket(ageBracket)}
                </a>
              </li>
            </ul>

            <div class="mt-2 flex flex-col gap-2">
              <InstallButtons {...buttons} cine={hero === "cine"} />
              {!best && (
                <p class="text-sm product-hero-muted max-w-md">
                  No source Tuxery reads provides this one.{" "}
                  {homepage ? (
                    <>
                      Check{" "}
                      <a href={homepage} class="link" target="_blank" rel="noopener">
                        the project's website
                      </a>
                      .
                    </>
                  ) : (
                    "Check the project's website."
                  )}
                </p>
              )}
              {costs.map((note) => {
                const [before, after] = note.link ? note.text.split(note.link.phrase) : [note.text];
                return (
                  <p key={note.id} class="flex items-start gap-1.5 text-sm max-w-xl">
                    <LuWallet class="text-base shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {before}
                      {note.link && (
                        <a href={note.link.url} class="link" target="_blank" rel="noopener">
                          {note.link.phrase}
                        </a>
                      )}
                      {after}
                    </span>
                  </p>
                );
              })}
            </div>
          </div>

          {hero === "shot" && (
            <button
              type="button"
              class="hidden md:block self-end -mb-16 rounded-t-box overflow-hidden border border-b-0 border-base-300 shadow-xl cursor-zoom-in bg-base-100 max-h-80"
              aria-label={`Open screenshot 1 of ${screenshots.length} of ${a.name}`}
              onClick$={() => (viewer.value = 0)}
            >
              <img
                src={screenshots[0]}
                alt=""
                class="w-full object-cover object-top"
                fetchPriority="high"
              />
            </button>
          )}
        </div>
      </section>

      {hero === "shot" && (
        <button
          type="button"
          class="md:hidden rounded-box overflow-hidden border border-base-300 cursor-zoom-in"
          aria-label={`Open screenshot 1 of ${screenshots.length} of ${a.name}`}
          onClick$={() => (viewer.value = 0)}
        >
          <img src={screenshots[0]} alt="" class="w-full object-cover object-top" />
        </button>
      )}

      <div
        ref={tabsRef}
        role="tablist"
        aria-label="Page sections"
        class={[
          "tabs tabs-border scroll-mt-28 overflow-x-auto flex-nowrap",
          hero === "shot" && "md:mt-10",
        ]}
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab.value === id}
            aria-controls={`panel-${id}`}
            class={["tab font-semibold whitespace-nowrap", tab.value === id && "tab-active"]}
            onClick$={() => (tab.value = id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="panel-overview"
        aria-labelledby="tab-overview"
        hidden={tab.value !== "overview"}
        class="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_21rem]"
      >
        <section class="min-w-0">
          <h2 class={SECTION_TITLE}>About</h2>
          {a.longDescription ? (
            <p class="whitespace-pre-line text-base-content/85 leading-relaxed">
              {a.longDescription}
            </p>
          ) : (
            <p class="text-base-content/70">{a.shortDescription}</p>
          )}
          <p class="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            {homepage && (
              <>
                <a href={homepage} class="link link-primary" target="_blank" rel="noopener">
                  {homepage === attribution?.url ? "Store page" : "Website"}
                </a>
                <span class="text-base-content/70">{hostOf(homepage)}</span>
              </>
            )}
            <button type="button" class="link link-primary" onClick$={() => showTab("links")}>
              {officialLinks.length > 0 ? "More links" : "Links and sources"}
            </button>
          </p>
          {(hasWhich || newestVersion) && (
            <p class="mt-3 text-xs text-base-content/70">
              This page describes {a.name}
              {hasWhich ? ` ${selectionLabel(selection)}` : ""}
              {newestVersion && isDefaultBuild ? `, version ${newestVersion}` : ""}. The description
              and screenshots are the same for every edition and version.
              {!isDefaultBuild && (
                <>
                  {" "}
                  <a href={buildPath(a.id, {})} class="link">
                    See {a.name} {selectionLabel({})}
                  </a>
                </>
              )}
            </p>
          )}
          {shotsCredit && !hasGallery && (
            <p class="mt-2 text-xs text-base-content/70">
              <ScreenshotCreditLine
                credit={shotsCredit}
                wrongImageUrl={fixUrl("Icon or screenshots")}
                single
              />
            </p>
          )}
        </section>

        <aside class="min-w-0 flex flex-col gap-8 lg:col-start-2 lg:row-start-1 lg:row-span-2">
          {know.length > 0 && (
            <section>
              <h2 class={SECTION_TITLE}>Good to know</h2>
              <ul class="flex flex-col gap-3.5">
                {know.map((item) => (
                  <li key={item.id} class="flex items-start gap-2.5">
                    {item.tone === "good" ? (
                      <LuCheck class="text-lg text-success shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <LuInfo
                        class="text-lg text-base-content/70 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <p class="font-semibold leading-snug">{item.title}</p>
                      <p class="text-sm text-base-content/70">{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2 class={SECTION_TITLE}>Details</h2>
            <dl class="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-3 text-sm">
              {facts.rating && (
                <>
                  <dt class="text-base-content/70">Rating</dt>
                  <dd>
                    <span class="font-semibold">{facts.rating.average.toFixed(1)} / 5</span>
                    <span class="block text-xs text-base-content/70">
                      {facts.rating.count.toLocaleString("en")} ratings
                    </span>
                  </dd>
                </>
              )}
              {a.license && (
                <>
                  <dt class="text-base-content/70">License</dt>
                  <dd class="break-words">
                    <span class="font-semibold">
                      {licenseKind === "free"
                        ? "Free software"
                        : licenseKind === "proprietary"
                          ? "Proprietary"
                          : a.license}
                    </span>
                    {licenseKind !== "unknown" && (
                      <span class="block text-xs text-base-content/70">{a.license}</span>
                    )}
                    {licenseHref && (
                      <a
                        href={licenseHref}
                        target={licenseHref.startsWith("/") ? undefined : "_blank"}
                        rel={licenseHref.startsWith("/") ? undefined : "noopener"}
                        class="link link-primary block text-xs mt-0.5"
                      >
                        What this license lets you do
                      </a>
                    )}
                  </dd>
                </>
              )}
              {facts.lastUpdated && latestRelease && (
                <>
                  <dt class="text-base-content/70">Latest release</dt>
                  <dd>
                    <span class="font-semibold">{latestRelease}</span>
                    <span class="block text-xs text-base-content/70">
                      {formatReleaseDate(facts.lastUpdated)}
                      {activity ? ` · ${activity.label.toLowerCase()}` : ""}
                    </span>
                  </dd>
                </>
              )}
              {facts.approxSizeBytes && (
                <>
                  <dt class="text-base-content/70">Download size</dt>
                  <dd>
                    <span class="font-semibold">{formatBytes(facts.approxSizeBytes)}</span>
                    <span class="block text-xs text-base-content/70">as a Flatpak, alone</span>
                  </dd>
                </>
              )}
              {installed.length > 0 && (
                <>
                  <dt class="text-base-content/70">Installed size</dt>
                  <dd>
                    <span class="font-semibold">
                      {installed.length === 1 || installed[0].bytes === installed.at(-1)?.bytes
                        ? formatBytes(installed[0].bytes)
                        : `${formatBytes(installed[0].bytes)} to ${formatBytes(installed.at(-1)?.bytes ?? 0)}`}
                    </span>
                    <span class="block text-xs text-base-content/70">
                      as distributions measure it
                    </span>
                  </dd>
                </>
              )}
              <dt class="text-base-content/70">Suitable for</dt>
              <dd class="font-semibold">{formatAgeBracket(ageBracket)}</dd>
              {facts.installsTotal !== undefined && (
                <>
                  <dt class="text-base-content/70">Installs</dt>
                  <dd>
                    <span class="font-semibold">{compactCount(facts.installsTotal)}</span>
                    <span class="block text-xs text-base-content/70">
                      on Flathub
                      {facts.installsLastMonth !== undefined &&
                        `, ${facts.installsLastMonth.toLocaleString("en")} in the last month`}
                    </span>
                    {installsChart && (
                      <svg
                        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
                        width={CHART.width}
                        height={CHART.height}
                        aria-label={installsChart.description}
                        class="mt-1.5 text-primary"
                      >
                        <title>{installsChart.description}</title>
                        <path d={installsChart.area} fill="currentColor" fill-opacity="0.15" />
                        <polyline
                          points={installsChart.line}
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.5"
                          stroke-linejoin="round"
                          stroke-linecap="round"
                        />
                      </svg>
                    )}
                  </dd>
                </>
              )}
              {a.languages?.length ? (
                <>
                  <dt class="text-base-content/70">Languages</dt>
                  <dd>
                    {a.languages.length > 8
                      ? `${a.languages.length} languages`
                      : a.languages.join(", ")}
                  </dd>
                </>
              ) : null}
              {accessibility.length > 0 && (
                <>
                  <dt class="text-base-content/70">Accessibility</dt>
                  <dd>
                    {accessibility.join(" · ")}
                    <span class="block text-xs text-base-content/70">
                      According to the developer.
                    </span>
                  </dd>
                </>
              )}
              {devices.length > 0 && (
                <>
                  <dt class="text-base-content/70">Devices</dt>
                  <dd>
                    <ul class="flex flex-wrap gap-1.5">
                      {devices.map((badge) => (
                        <li key={badge.id}>
                          <span class="badge badge-outline badge-sm" title={badge.tip}>
                            {badge.label}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <span class="block text-xs text-base-content/70 mt-0.5">
                      According to the developer.
                    </span>
                  </dd>
                </>
              )}
              {a.publisher && a.publisher !== a.developer && (
                <>
                  <dt class="text-base-content/70">Publisher</dt>
                  <dd>{a.publisher}</dd>
                </>
              )}
            </dl>
          </section>
        </aside>

        <div class="min-w-0 flex flex-col gap-8">
          {hasGallery && (
            <section>
              <h2 class={SECTION_TITLE}>
                {a.videos?.length ? "Screenshots and videos" : "Screenshots"}
              </h2>
              <ProductGallery
                screenshots={screenshots}
                appName={a.name}
                from={galleryFrom}
                viewer={viewer}
              />
              {a.videos?.length ? (
                <div class="mt-2 flex gap-3 overflow-x-auto p-1">
                  {a.videos.map((src) => (
                    <video key={src} src={src} controls class="h-48 rounded-box shrink-0">
                      <track kind="captions" label="No captions available" />
                    </video>
                  ))}
                </div>
              ) : null}
              {shotsCredit && (
                <p class="mt-2 text-xs text-base-content/70">
                  <ScreenshotCreditLine
                    credit={shotsCredit}
                    wrongImageUrl={fixUrl("Icon or screenshots")}
                  />
                </p>
              )}
            </section>
          )}

          {/* Suite main app: link out to each separately-installable component. */}
          {a.suite?.role === "main" && a.suite.components && a.suite.components.length > 0 && (
            <section>
              <h2 class={SECTION_TITLE}>What's in {a.name}</h2>
              <p class="text-sm text-base-content/70 mb-3">
                Some sources install {a.name} all at once. You can also install each of these on its
                own.
              </p>
              <div class="flex flex-wrap gap-2">
                {a.suite.components.map((component) => (
                  <a
                    key={component.id}
                    href={`/app/${encodeURIComponent(component.id)}/`}
                    class="btn btn-outline btn-sm"
                  >
                    {component.name}
                  </a>
                ))}
              </div>
            </section>
          )}

          {a.features?.length ? (
            <section>
              <h2 class={SECTION_TITLE}>Features</h2>
              <ul class="list-disc list-inside text-base-content/85">
                {a.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {facts.changelog ? (
            <section>
              <h2 class={SECTION_TITLE}>What's new</h2>
              <p class="whitespace-pre-line text-base-content/85">{facts.changelog}</p>
            </section>
          ) : null}

          {a.requirements ? (
            <section>
              <h2 class={SECTION_TITLE}>Requirements</h2>
              <p class="text-base-content/85">{a.requirements}</p>
            </section>
          ) : null}

          {a.reviews?.length ? (
            <section>
              <h2 class={SECTION_TITLE}>Reviews</h2>
              <ul class="flex flex-col gap-3">
                {a.reviews.map((review) => (
                  <li key={review.author} class="border border-base-300 rounded-box p-3">
                    <div class="text-sm font-medium">
                      {review.author} · ★ {review.rating}
                    </div>
                    <p class="text-sm text-base-content/70 mt-1">{review.text}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Forks, successors, unofficial clients, ... — catalog's
              product-families relations — then apps of the same category.
              A related app missing from the published dataset still gets
              a plain link. */}
          {relationGroups.map(([label, apps]) => {
            const cards = apps
              .map((related) => relatedById.get(related.id))
              .filter((card): card is AppSummary => card !== undefined);
            const missing = apps.filter((related) => !relatedById.has(related.id));
            return (
              <section key={label}>
                <h2 class={SECTION_TITLE}>
                  {label}
                  {label.endsWith("of") || label.endsWith("for") || label.endsWith("by")
                    ? ""
                    : ` of ${a.name}`}
                </h2>
                {cards.length > 0 && (
                  <div class="grid gap-3 sm:grid-cols-2">
                    {cards.slice(0, RELATED_SHOWN).map((card) => (
                      <AppCardLink key={card.id} app={card} linkClass="block min-w-0" />
                    ))}
                  </div>
                )}
                {cards.length > RELATED_SHOWN && (
                  <details class="mt-3">
                    <summary class="link link-primary cursor-pointer w-fit text-sm">
                      Show {cards.length - RELATED_SHOWN} more
                    </summary>
                    <div class="grid gap-3 sm:grid-cols-2 mt-3">
                      {cards.slice(RELATED_SHOWN).map((card) => (
                        <AppCardLink key={card.id} app={card} linkClass="block min-w-0" />
                      ))}
                    </div>
                  </details>
                )}
                {missing.length > 0 && (
                  <div class="flex flex-wrap gap-2 mt-2">
                    {missing.map((related) => (
                      <a
                        key={related.id}
                        href={`/app/${encodeURIComponent(related.id)}/`}
                        class="btn btn-outline btn-sm"
                      >
                        {related.name}
                      </a>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {relatedApps.value.similar.length > 0 && (
          <section class="min-w-0 lg:col-span-2">
            <div class="flex items-baseline justify-between mb-3">
              <h2 class="text-xl font-bold">More in {a.category}</h2>
              <a href={categoryPageHref(a.category)} class="link link-primary text-sm">
                Browse all →
              </a>
            </div>
            <HorizontalScroller ariaLabel={`More in ${a.category}`}>
              {relatedApps.value.similar.map((card) => (
                <AppCardLink key={card.id} app={card} linkClass="block w-64 shrink-0 snap-start" />
              ))}
            </HorizontalScroller>
          </section>
        )}
      </div>

      <div
        role="tabpanel"
        id="panel-install"
        aria-labelledby="tab-install"
        hidden={tab.value !== "install"}
        class="flex flex-col gap-8"
      >
        <InstallTable app={a} selection={selection} assistant={assistant} />

        {(archs.length > 0 ||
          runtimes.length > 0 ||
          sandbox ||
          installed.length > 1 ||
          (facts.releases && facts.releases.length > 1) ||
          availableViaAll.length > 0) && (
          <details class="collapse collapse-arrow bg-base-100/70 border border-base-300">
            <summary class="collapse-title font-medium">Technical details</summary>
            <dl class="collapse-content grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
              {installed.length > 1 && (
                <div>
                  <dt class="text-xs text-base-content/70">Installed size, by source</dt>
                  <dd>
                    <ul class="mt-1 flex flex-col gap-0.5">
                      {installed.map((entry) => (
                        <li key={entry.group} class="flex justify-between gap-3">
                          <span>{entry.group}</span>
                          <span class="text-base-content/70 whitespace-nowrap">
                            {formatBytes(entry.bytes)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <span class="block text-xs text-base-content/70 mt-1">
                      As each distribution measures it. Other software it needs isn't counted.
                    </span>
                  </dd>
                </div>
              )}
              {archs.length > 0 && (
                <div>
                  <dt class="text-xs text-base-content/70">Processor types</dt>
                  <dd>
                    {archs.join(", ")}
                    <span class="block text-xs text-base-content/70">
                      As the sources list them.
                    </span>
                  </dd>
                </div>
              )}
              {runtimes.length > 0 && (
                <div>
                  <dt class="text-xs text-base-content/70">Flatpak runtime</dt>
                  <dd>
                    {runtimes.join(", ")}
                    <span class="block text-xs text-base-content/70">
                      Shared components, installed once for all the Flatpak apps that use them.
                    </span>
                  </dd>
                </div>
              )}
              {sandbox && (
                <div>
                  <dt class="text-xs text-base-content/70">
                    <a href="/docs/glossary/#sandbox" class="link">
                      Flatpak sandbox
                    </a>
                  </dt>
                  <dd>
                    <span class="font-medium">{sandbox.label}</span>
                    <p class="text-xs text-base-content/70 mt-0.5">{sandbox.explanation}</p>
                    {sandbox.notes.length > 0 && (
                      <details class="mt-1">
                        <summary class="link link-primary text-xs cursor-pointer w-fit">
                          What it can access
                        </summary>
                        <ul class="text-xs text-base-content/80 mt-1 flex flex-col gap-0.5 list-disc pl-4">
                          {sandbox.notes.map((note) => (
                            <li key={note.text}>{note.text}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </dd>
                </div>
              )}
              {facts.releases && facts.releases.length > 1 && (
                <div>
                  <dt class="text-xs text-base-content/70">
                    Last {facts.releases.length} releases
                  </dt>
                  <dd>
                    <ul class="mt-1 flex flex-col gap-0.5">
                      {facts.releases.map((release) => (
                        <li key={release.version} class="flex justify-between gap-3">
                          <span class="font-mono text-xs break-all">{release.version}</span>
                          <span class="text-base-content/70 whitespace-nowrap">
                            {release.date ? formatReleaseDate(release.date) : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              )}
              {availableViaAll.length > 0 && (
                <div class="sm:col-span-2">
                  <dt class="text-xs text-base-content/70">
                    Every package, all editions and versions ({availableViaAll.length})
                  </dt>
                  <dd class="text-xs text-base-content/80 mt-1">{availableViaAll.join(", ")}</dd>
                </div>
              )}
            </dl>
          </details>
        )}
      </div>

      {/* Extensions, plugins, themes, language packs, ... — never cards of their own. */}
      {a.companions && a.companions.length > 0 && (
        <section
          role="tabpanel"
          id="panel-addons"
          aria-labelledby="tab-addons"
          hidden={tab.value !== "addons"}
        >
          <h2 class={SECTION_TITLE}>Add-ons</h2>
          <div class="flex flex-col gap-2">
            {groupCompanions(a.companions).map(([kind, companions]) => {
              const total = a.companionCounts?.[kind] ?? companions.length;
              return (
                <details key={kind} class="collapse collapse-arrow bg-base-200">
                  <summary class="collapse-title text-sm font-medium">
                    {COMPANION_KIND_LABELS[kind]} ({total})
                  </summary>
                  <div class="collapse-content">
                    {total > companions.length && (
                      <p class="text-xs text-base-content/70 mb-2">
                        The {companions.length} found in the most sources, out of {total}.
                      </p>
                    )}
                    <ul class="flex flex-col gap-1 text-sm">
                      {companions.map((companion) => (
                        <li key={companion.name}>
                          <span class="font-medium">{companion.name}</span>
                          {companion.description && (
                            <span class="text-base-content/70">: {companion.description}</span>
                          )}
                          <span class="text-xs text-base-content/70">
                            {" "}
                            (
                            {unique(
                              companion.packages
                                .filter((pkg) => isInstallSource(pkg.source))
                                .map((pkg) => SOURCE_LABELS[pkg.source]),
                            ).join(", ")}
                            )
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      )}

      <div
        role="tabpanel"
        id="panel-links"
        aria-labelledby="tab-links"
        hidden={tab.value !== "links"}
        class="flex flex-col gap-10"
      >
        {(homepage || officialLinks.length > 0) && (
          <section>
            <h2 class={SECTION_TITLE}>From the people who make {a.name}</h2>
            <div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {homepage && (
                <a href={homepage} class={LINK_TILE} target="_blank" rel="noopener">
                  <span class={LINK_TILE_ICON}>
                    <LuGlobe aria-hidden="true" />
                  </span>
                  <span class="flex flex-col min-w-0">
                    <span class="font-semibold leading-snug">
                      {homepage === attribution?.url ? "Store page" : "Website"}
                    </span>
                    <span class="text-xs text-base-content/70 truncate">{hostOf(homepage)}</span>
                  </span>
                </a>
              )}
              {officialLinks.map((link) => {
                const Icon = LINK_ICONS[link.type];
                return (
                  <a
                    key={link.type}
                    href={link.href}
                    class={LINK_TILE}
                    target="_blank"
                    rel="noopener"
                  >
                    <span class={LINK_TILE_ICON}>
                      <Icon aria-hidden="true" />
                    </span>
                    <span class="flex flex-col min-w-0">
                      <span class="font-semibold leading-snug">{link.label}</span>
                      <span class="text-xs text-base-content/70 truncate">{hostOf(link.href)}</span>
                    </span>
                  </a>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h2 class={SECTION_TITLE}>Where this page's information comes from</h2>
          {installSourcePackages.length > 0 ? (
            <>
              <p>
                This page merges{" "}
                <b class="font-extrabold">
                  {installSourcePackages.length === 1
                    ? "1 listing"
                    : `${installSourcePackages.length} listings`}
                </b>{" "}
                from{" "}
                <b class="font-extrabold">
                  {sourceGroups.length === 1 ? "1 place" : `${sourceGroups.length} places`}
                </b>
                :
              </p>
              <ul class="mt-2 flex flex-wrap gap-1.5">
                {sourceGroups.map((group) => (
                  <li key={group} class="badge badge-outline">
                    {group}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p class="text-base-content/70">No source lists a package for it yet.</p>
          )}
          {confidence.length > 0 && (
            <ul class="mt-3 flex flex-col gap-1 text-sm">
              {confidence.map((note) => (
                <li key={note.text} title={note.title} class="inline-flex items-start gap-1.5">
                  {note.tone === "good" ? (
                    <LuCheck class="text-success shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <LuAlertTriangle class="text-warning shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  {note.text}
                </li>
              ))}
            </ul>
          )}
          {stats.value.generatedAt && (
            <p class="mt-3 text-sm text-base-content/70">
              Catalog last updated {formatReleaseDate(stats.value.generatedAt)}.
            </p>
          )}
          {/* What each source says, side by side: where the merged page's
              name, version or license came from, and where sources differ. */}
          {installSourcePackages.length > 1 && (
            <details class="mt-3">
              <summary class="link link-primary cursor-pointer w-fit">
                See how each source lists it
              </summary>
              <div class="mt-2 overflow-x-auto rounded-box border border-base-300">
                <table class="table table-sm">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Name</th>
                      <th>Version</th>
                      <th>Built by</th>
                      <th>License</th>
                      <th>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {installSourcePackages.map((pkg) => (
                      <tr key={`${pkg.source}:${pkg.name}`} class="align-top">
                        <td class="whitespace-nowrap">{formatSourceLabel(pkg)}</td>
                        <td class="font-mono text-xs break-all">{pkg.name}</td>
                        <td class="font-mono text-xs break-all">
                          {pkg.version && pkg.version !== "unknown" ? pkg.version : "—"}
                        </td>
                        <td class="whitespace-nowrap">
                          {provenanceInfo(pkg.provenance)?.label ?? "—"}
                        </td>
                        <td class="text-xs min-w-24 break-words">{pkg.license ?? "—"}</td>
                        <td class="text-xs min-w-60">{pkg.description ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </section>

        <section>
          <h2 class={SECTION_TITLE}>Help improve this page</h2>
          <div class="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <div>
              <h3 class="font-bold mb-1">What this page is missing</h3>
              {issues.length > 0 ? (
                <>
                  <p class="text-sm text-base-content/70 mb-3">
                    Details this page doesn't have, or isn't sure about. If you know the answer,
                    tell us: it takes one click and one sentence.
                  </p>
                  <ul class="flex flex-col gap-2">
                    {issues.map((issue) => (
                      <li
                        key={issue.id}
                        class="flex items-baseline justify-between gap-3 rounded-box border border-base-300 px-3 py-2.5 text-sm"
                      >
                        <span>
                          <span class="font-medium">{issue.title}.</span>
                          <span class="text-base-content/70"> {issue.detail}</span>
                        </span>
                        <a href={fixUrl(issue.field)} class="link link-primary whitespace-nowrap">
                          Help fix it
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p class="text-sm text-base-content/70">Nothing that we know of.</p>
              )}
              <a
                href={labelledIssuesUrl("help wanted")}
                class="link text-sm text-base-content/70 inline-block mt-3"
                target="_blank"
                rel="noopener"
              >
                Other ways to help the catalog
              </a>
            </div>
            <div>
              <h3 class="font-bold mb-3">Something else?</h3>
              <div class="grid gap-2.5 sm:grid-cols-2">
                <a href={fixUrl()} class={LINK_TILE}>
                  <span class={LINK_TILE_ICON}>
                    <LuPencil aria-hidden="true" />
                  </span>
                  <span class="flex flex-col min-w-0">
                    <span class="font-semibold leading-snug">Report a problem</span>
                    <span class="text-xs text-base-content/70">
                      A wrong name, description, link or category
                    </span>
                  </span>
                </a>
                <a href={fixUrl("Icon or screenshots")} class={LINK_TILE}>
                  <span class={LINK_TILE_ICON}>
                    <LuImage aria-hidden="true" />
                  </span>
                  <span class="flex flex-col min-w-0">
                    <span class="font-semibold leading-snug">Wrong screenshot or icon?</span>
                    <span class="text-xs text-base-content/70">
                      Tell us which one and what it should be
                    </span>
                  </span>
                </a>
                <a
                  href={feedbackUrl({ from: location.url.pathname, kind: "other" })}
                  class={LINK_TILE}
                >
                  <span class={LINK_TILE_ICON}>
                    <LuFlag aria-hidden="true" />
                  </span>
                  <span class="flex flex-col min-w-0">
                    <span class="font-semibold leading-snug">
                      {isGame ? "Report this game" : "Report this app"}
                    </span>
                    <span class="text-xs text-base-content/70">
                      Something harmful or misleading
                    </span>
                  </span>
                </a>
                <a
                  href={`/claim/?app=${encodeURIComponent(a.id)}`}
                  rel="nofollow"
                  class={LINK_TILE}
                >
                  <span class={LINK_TILE_ICON}>
                    <LuBadgeCheck aria-hidden="true" />
                  </span>
                  <span class="flex flex-col min-w-0">
                    <span class="font-semibold leading-snug">
                      {isGame ? "Is this your game?" : "Is this your app?"}
                    </span>
                    <span class="text-xs text-base-content/70">
                      Tell us and help keep this page accurate
                    </span>
                  </span>
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>

      <InstallAssistant
        app={a}
        pageSelection={selection}
        costs={costs}
        state={assistant}
        totalWays={ways.length}
        onSeeAll$={() => showTab("install")}
      />
      {screenshots.length > 0 && (
        <ScreenshotViewer screenshots={screenshots} appName={a.name} index={viewer} />
      )}
    </div>
  );
});

export const head: DocumentHead = ({ resolveValue }) => {
  const app = resolveValue(useApp);
  const unavailable = resolveValue(useCatalogUnavailable);
  return {
    title: app
      ? `${app.name} — Tuxery`
      : unavailable
        ? "Temporarily unavailable — Tuxery"
        : "App not found — Tuxery",
    meta: app
      ? [
          { name: "description", content: app.shortDescription },
          ...pageImageMeta(socialImageFor(app.iconUrl)),
        ]
      : [],
    // What the page describes, for search engines (`~/structured-data`):
    // the product, under its canonical URL, whichever build the path names.
    scripts: app
      ? [
          {
            key: "software-application",
            props: { type: "application/ld+json" },
            script: jsonLdScript(softwareApplication(app, canonicalUrl(buildPath(app.id, {})))),
          },
        ]
      : [],
  };
};
