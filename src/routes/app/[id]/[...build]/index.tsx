import { $, component$, useSignal, useStore, useVisibleTask$ } from "@qwik.dev/core";
import { routeLoader$, useLocation } from "@qwik.dev/router";
import type { DocumentHead } from "@qwik.dev/router";
import { unique } from "helpers4/array";
import {
  LuActivity,
  LuAlertTriangle,
  LuBadgeCheck,
  LuChevronDown,
  LuBookOpen,
  LuBug,
  LuCheck,
  LuCode,
  LuFlag,
  LuGlobe,
  LuHardDrive,
  LuHeart,
  LuHelpCircle,
  LuHistory,
  LuImage,
  LuLanguages,
  LuLock,
  LuMail,
  LuPackage,
  LuPencil,
  LuShield,
  LuSparkles,
  LuStar,
  LuUnlock,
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
import { goodToKnow, type KnowItem } from "~/good-to-know";
import { installWays, mainAction, needsSetup, waysForSystem } from "~/install-ways";
import { projectLinks, steamPage, type ProjectLinkType } from "~/project-links";
import { officialPage, opensOnWebsite } from "~/publisher-page";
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
  riskLabel,
  trackLabel,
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
  movedProductPath,
  packagesOf,
  selectEdition,
  selectionLabel,
  versionsByEdition,
  type BuildSelection,
} from "~/product-builds";
import { AppCardLink } from "~/components/app-card/app-card";
import { CategoryIcon } from "~/components/category-icon/category-icon";
import { categoryPageHref, categoryTrail } from "~/categories";
import { HorizontalScroller } from "~/components/horizontal-scroller/horizontal-scroller";
import { InstallHelper, type HelperState } from "~/components/product/install-helper";
import { InstallButtons } from "~/components/product/install-buttons";
import { OpenWebsite } from "~/components/product/open-website";
import { WaysToInstall } from "~/components/product/install-table";
import {
  ProductGallery,
  ScreenshotCreditLine,
  ScreenshotViewer,
  galleryItems,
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
 * The edition and version the page is about: always the product's default
 * one (Standard · Stable when it has it, see `defaultSelection`). A product
 * has one page: its other editions and versions are picked in the helper
 * and in the table of ways to install, without leaving it. The addresses
 * each combination used to have (`/app/firefox/esr/`) lead back here.
 */
export const useBuildSelection = routeLoader$(async (requestEvent): Promise<BuildSelection> => {
  const app = await requestEvent.resolveValue(useApp);
  if (!app) return {};
  if ((requestEvent.params.build ?? "") !== "") {
    throw requestEvent.redirect(302, buildPath(app.id, {}));
  }
  return defaultSelection(app.packages);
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

const SECTION_TITLE = "text-xl font-bold mb-3";
/** A section of the page's foot: its name and a word about it on the left, its content on the right. */
const RULE =
  "grid gap-x-8 gap-y-3 py-5 border-t border-base-300 lg:grid-cols-[17.5rem_minmax(0,1fr)]";
/** The same inside Tuxery's own block. */
const OUR_RULE =
  "grid gap-x-8 gap-y-3 py-5 border-t border-primary/25 lg:grid-cols-[16rem_minmax(0,1fr)]";
const RULE_TITLE = "text-lg font-bold leading-snug";
const RULE_SAY = "text-sm text-base-content/70";
/** A link of the foot: an icon, a word, a line under it. No box. */
const PLAIN_LINK = "group flex items-start gap-2.5 py-2";
const PLAIN_LINK_ICON = "text-primary text-lg shrink-0 mt-0.5";
const PLAIN_LINK_WORD =
  "font-semibold leading-snug underline decoration-base-content/25 underline-offset-4 group-hover:decoration-primary";
/** A row of the information dictionary: the word quiet, its value plain. */
const INFO_ROW = "flex justify-between gap-4 py-2 border-t border-base-300 first:border-t-0";
const INFO_WORD = "text-base-content/70 shrink-0";
const INFO_VALUE = "text-right min-w-0 break-words";

/** The picture that goes with each "In short" fact. */
const KNOW_ICONS: Record<KnowItem["id"], typeof LuGlobe> = {
  publisher: LuBadgeCheck,
  license: LuUnlock,
  activity: LuActivity,
  sandbox: LuShield,
  purchases: LuWallet,
  ai: LuSparkles,
};

/** The description is folded when it runs longer than this. */
const ABOUT_FOLD = 420;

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
  const viewer = useSignal<number | undefined>();
  const helper = useStore<HelperState>({
    open: false,
    wish: "simple",
    stuck: false,
    track: buildSelection.value.track,
    risk: buildSelection.value.risk,
  });
  const waysExpanded = useSignal(false);
  const aboutOpen = useSignal(false);
  const moreInfo = useSignal(false);
  /** The folded part to open, when a link elsewhere on the page leads to it. */
  const fold = useSignal<string>();
  /** The kind of add-ons whose list is open at the foot of the page. */
  const addonKind = useSignal<string>();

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

  // Pictures and videos are hot-linked from wherever each source keeps
  // them: one that no longer loads leaves the page instead of a broken tile.
  useVisibleTask$(({ cleanup }) => {
    const drop = (media: Element) => {
      (media.closest<HTMLElement>("[data-shot]") ?? (media as HTMLElement)).hidden = true;
    };
    for (const img of document.querySelectorAll<HTMLImageElement>(
      "[data-shot] img, img[data-shot]",
    )) {
      if (img.complete && img.naturalWidth === 0) drop(img);
    }
    const onError = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("[data-shot]")) drop(target);
    };
    document.addEventListener("error", onError, true);
    cleanup(() => document.removeEventListener("error", onError, true));
  });

  const showFold = $((id: string) => {
    fold.value = id;
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  });
  const showAllWays = $(() => {
    waysExpanded.value = true;
    document.getElementById("ways")?.scrollIntoView({ block: "start" });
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
  const steam = steamPage(a.links);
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
  const gallery = galleryItems(screenshots, a.videos ?? [], hero === "shot");
  const hasGallery = gallery.length > galleryFrom;
  const picks = storePicks(a.storeCollections);
  const installSourcePackages = a.packages.filter((pkg) => isInstallSource(pkg.source));
  // A page its publisher keeps, and where a page with nothing to install sends people.
  const official = officialPage(a);
  const opens = opensOnWebsite(a) ? homepage : undefined;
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
  const pageVersions = versions[selection.track ?? ""] ?? [];
  const hasWhich = editions.length > 1 || Object.values(versions).some((list) => list.length > 1);

  // The ways to install the combination shown, for the visitor's system.
  const selectedOs = findOsEntry(settings.osId.value);
  const ways = installWays(selectedPackages, a.homepage);
  const forSystem = waysForSystem(ways, settings.installGroups.value, selectedOs);
  const best = forSystem.best ?? forSystem.elsewhere[0];
  const action = best ? mainAction(best) : undefined;
  // A setup the main button's source may still need, once: said next to it.
  const setupHint =
    best && action?.kind !== "steps" && needsSetup(best, settings.installGroups.value, selectedOs)
      ? best.label
      : undefined;
  const canChoose = ways.length > 1 || hasWhich;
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
  const newestVersion = isDefaultBuild ? facts.releases?.[0]?.version : undefined;
  // The largest figure the distributions give: the smallest is often a
  // stub package that only pulls the real one in.
  const size = installed.at(-1)?.bytes ?? facts.approxSizeBytes;
  // The figures under the header: the few a newcomer looks for first.
  const stickers = [
    official && {
      id: "official",
      Icon: LuBadgeCheck,
      tone: "bg-primary",
      value: "Official page",
      label: `kept by ${official.keptBy}`,
    },
    facts.rating && {
      id: "rating",
      Icon: LuStar,
      tone: "bg-amber-600",
      value: `${facts.rating.average.toFixed(1)} out of 5`,
      label: `${facts.rating.count.toLocaleString("en")} ratings`,
    },
    licenseKind !== "unknown" && {
      id: "license",
      Icon: licenseKind === "free" ? LuUnlock : LuLock,
      tone: "bg-emerald-700",
      value: licenseKind === "free" ? "Free software" : "Proprietary",
      label: licenseShortName ?? "license",
    },
    latestRelease && {
      id: "updated",
      Icon: LuHistory,
      tone: "bg-sky-700",
      value: latestRelease,
      label: "latest release",
    },
    size !== undefined && {
      id: "size",
      Icon: LuHardDrive,
      tone: "bg-violet-700",
      value: formatBytes(size),
      label: installed.length > 0 ? "installed size" : "download size",
    },
    {
      id: "age",
      Icon: LuUsers,
      tone: "bg-rose-700",
      value: formatAgeBracket(ageBracket),
      label: "suitable for",
    },
  ].filter((sticker) => sticker !== false && sticker !== undefined && sticker !== "");
  const under = [
    a.developer ? `By ${a.developer}` : undefined,
    best ? `from ${best.label}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const buttons = { action, canChoose, selection, helper };
  const longAbout = (a.longDescription?.length ?? 0) > ABOUT_FOLD;
  const hasMoreInfo =
    facts.installsTotal !== undefined ||
    picks.length > 0 ||
    accessibility.length > 0 ||
    devices.length > 0 ||
    archs.length > 0 ||
    runtimes.length > 0 ||
    Boolean(sandbox) ||
    installed.length > 1 ||
    Boolean(facts.releases && facts.releases.length > 1) ||
    Boolean(a.languages?.length) ||
    Boolean(a.publisher && a.publisher !== a.developer);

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
            {opens ? <OpenWebsite href={opens} compact /> : <InstallButtons {...buttons} compact />}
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
            data-shot
          />
        )}
        <div
          class={[
            "product-hero-in max-w-6xl mx-auto px-4 md:px-6 grid gap-8 items-center",
            hero === "cine" ? "pt-36 md:pt-56 pb-14" : "pt-6 pb-14 md:pt-9 md:pb-16",
            hero === "shot" && "md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-12",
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
                <li aria-current="page" class="product-hero-muted">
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
            <div class="mt-2">
              {opens ? (
                <>
                  <OpenWebsite href={opens} cine={hero === "cine"} />
                  <p class="mt-2 text-sm product-hero-muted max-w-md">
                    Nothing to install: it opens on{" "}
                    <a href={opens} class="link" target="_blank" rel="noopener">
                      {hostOf(opens)}
                    </a>
                    .
                  </p>
                </>
              ) : (
                <InstallButtons
                  {...buttons}
                  setupHint={setupHint}
                  under={under}
                  cine={hero === "cine"}
                />
              )}
              {!best && !opens && (
                <p class="mt-2 text-sm product-hero-muted max-w-md">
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
            </div>
          </div>

          {hero === "shot" && (
            <button
              type="button"
              class="hidden md:block rounded-box overflow-hidden border border-base-300 shadow-xl cursor-zoom-in bg-base-100 max-h-[26rem]"
              data-shot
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

      {/* The figures a newcomer looks for first, as stickers half on the
          header: lighter than a ruled strip, and each one a plain word. */}
      <ul class="relative z-10 -mt-14 flex flex-wrap gap-2.5" aria-label="At a glance">
        {stickers.map(
          (sticker) =>
            sticker && (
              <li
                key={sticker.id}
                class="flex items-center gap-2.5 rounded-full border border-base-300 bg-base-100 py-1.5 pl-1.5 pr-4 shadow-md odd:-rotate-1 even:rotate-1"
              >
                <span
                  class={[
                    "size-9 rounded-full grid place-items-center text-white text-lg",
                    sticker.tone,
                  ]}
                >
                  <sticker.Icon aria-hidden="true" />
                </span>
                <span class="flex flex-col leading-tight">
                  <span class="font-bold text-sm">{sticker.value}</span>
                  <span class="text-xs text-base-content/70">{sticker.label}</span>
                </span>
              </li>
            ),
        )}
      </ul>

      {hero === "shot" && (
        <button
          type="button"
          class="md:hidden rounded-box overflow-hidden border border-base-300 cursor-zoom-in"
          data-shot
          aria-label={`Open screenshot 1 of ${screenshots.length} of ${a.name}`}
          onClick$={() => (viewer.value = 0)}
        >
          <img src={screenshots[0]} alt="" class="w-full object-cover object-top" />
        </button>
      )}

      <div class="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div class="min-w-0 flex flex-col gap-10">
          {hasGallery && (
            <section>
              <ProductGallery items={gallery} appName={a.name} from={galleryFrom} viewer={viewer} />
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

          <section>
            <h2 class={SECTION_TITLE}>About</h2>
            <p
              class={[
                "whitespace-pre-line text-base-content/85 leading-relaxed",
                longAbout && !aboutOpen.value && "line-clamp-4",
              ]}
            >
              {a.longDescription ?? a.shortDescription}
            </p>
            {longAbout && (
              <button
                type="button"
                class="link link-primary font-semibold text-sm mt-2"
                aria-expanded={aboutOpen.value}
                onClick$={() => (aboutOpen.value = !aboutOpen.value)}
              >
                {aboutOpen.value ? "Show less" : "Read more"}
              </button>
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

          {know.length > 0 && (
            <section>
              <h2 class={SECTION_TITLE}>In short</h2>
              {/* One tile per fact, each with its own picture: a column of
                  ticks read as a to-do list someone had filled in. */}
              <ul class="grid gap-2.5 sm:grid-cols-2">
                {know.map((item) => {
                  const Icon =
                    item.id === "license" && item.tone === "info" ? LuLock : KNOW_ICONS[item.id];
                  return (
                    <li
                      key={item.id}
                      class="flex items-start gap-3 rounded-box border border-base-300 bg-base-100 p-3.5"
                    >
                      <span
                        class={[
                          "size-10 shrink-0 rounded-field grid place-items-center text-xl",
                          item.tone === "good"
                            ? "bg-success/15 text-success"
                            : "bg-base-200 text-base-content/70",
                        ]}
                      >
                        <Icon aria-hidden="true" />
                      </span>
                      <div>
                        <p class="font-semibold leading-snug">{item.title}</p>
                        <p class="text-sm text-base-content/70">{item.detail}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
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

          {facts.changelog ? (
            <section>
              <h2 class={SECTION_TITLE}>What's new</h2>
              <p class="whitespace-pre-line text-base-content/85">{facts.changelog}</p>
            </section>
          ) : null}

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
        </div>

        <aside class="min-w-0 text-sm">
          <h2 class={SECTION_TITLE}>Information</h2>
          <dl>
            {/* What the page and its Install button are about, and the
                other editions and versions: each opens the helper on it. */}
            {editions.length > 1 && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Edition</dt>
                <dd class={INFO_VALUE}>
                  <span class="font-semibold">{trackLabel(selection.track)}</span>
                  <span class="block text-xs">
                    {editions
                      .filter((edition) => edition.value !== selection.track)
                      .map((edition) => {
                        const track = edition.value;
                        return (
                          <button
                            key={edition.label}
                            type="button"
                            class="link link-primary ml-2"
                            onClick$={() => {
                              const next = selectEdition(versions, track, {});
                              helper.track = next.track;
                              helper.risk = next.risk;
                              helper.wish = "simple";
                              helper.stuck = false;
                              helper.open = true;
                            }}
                          >
                            {edition.label}
                          </button>
                        );
                      })}
                  </span>
                </dd>
              </div>
            )}
            {pageVersions.length > 1 && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Version</dt>
                <dd class={INFO_VALUE}>
                  <span class="font-semibold">{riskLabel(selection.risk)}</span>
                  <span class="block text-xs">
                    {pageVersions
                      .filter((version) => version.value !== selection.risk)
                      .map((version) => {
                        const risk = version.value;
                        const track = selection.track;
                        return (
                          <button
                            key={version.label}
                            type="button"
                            class="link link-primary ml-2"
                            onClick$={() => {
                              helper.track = track;
                              helper.risk = risk;
                              helper.wish = "simple";
                              helper.stuck = false;
                              helper.open = true;
                            }}
                          >
                            {version.label}
                          </button>
                        );
                      })}
                  </span>
                </dd>
              </div>
            )}
            {a.developer && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Developer</dt>
                <dd class={INFO_VALUE}>
                  {a.developer}
                  {hasVerifiedPackage && (
                    <a
                      href="/docs/glossary/#verified"
                      class="ml-1.5 inline-flex items-center gap-1 text-success font-semibold"
                      title={`Flathub has checked who publishes this ${isGame ? "game" : "app"}`}
                    >
                      <LuBadgeCheck aria-hidden="true" />
                      Verified
                    </a>
                  )}
                </dd>
              </div>
            )}
            <div class={INFO_ROW}>
              <dt class={INFO_WORD}>Category</dt>
              <dd class={INFO_VALUE}>
                <a href={categoryPageHref(a.category)} class="link link-hover">
                  {a.subcategory ?? a.category}
                </a>
              </dd>
            </div>
            {a.suite?.role === "component" && a.suite.mainApp && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Part of</dt>
                <dd class={INFO_VALUE}>
                  <a href={`/app/${encodeURIComponent(a.suite.mainApp.id)}/`} class="link">
                    Part of {a.suite.mainApp.name}
                  </a>
                </dd>
              </div>
            )}
            {newestVersion && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Version</dt>
                <dd class={INFO_VALUE}>{newestVersion}</dd>
              </div>
            )}
            {facts.lastUpdated && latestRelease && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Latest release</dt>
                <dd class={INFO_VALUE}>{formatReleaseDate(facts.lastUpdated)}</dd>
              </div>
            )}
            {facts.rating && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Rating</dt>
                <dd class={INFO_VALUE}>
                  <UnifiedRating
                    average={facts.rating.average}
                    count={facts.rating.count}
                    bySource={summarizeRatingsBySource(ratingPackages)}
                    focusable
                  />
                </dd>
              </div>
            )}
            {a.license && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>License</dt>
                <dd class={INFO_VALUE}>
                  {a.license}
                  {licenseHref && (
                    <a
                      href={licenseHref}
                      target={licenseHref.startsWith("/") ? undefined : "_blank"}
                      rel={licenseHref.startsWith("/") ? undefined : "noopener"}
                      class="link link-primary block text-xs"
                    >
                      What this license lets you do
                    </a>
                  )}
                </dd>
              </div>
            )}
            {size !== undefined && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Size</dt>
                <dd class={INFO_VALUE}>
                  {installed.length > 1 && installed[0].bytes !== installed.at(-1)?.bytes
                    ? `${formatBytes(installed[0].bytes)} to ${formatBytes(installed.at(-1)?.bytes ?? 0)}`
                    : formatBytes(size)}
                </dd>
              </div>
            )}
            {/* Always there: an unrated app says so rather than look all ages. */}
            <div class={INFO_ROW}>
              <dt class={INFO_WORD}>Age</dt>
              <dd class={INFO_VALUE}>
                <a
                  href="/docs/glossary/#age-rating"
                  class="link link-hover"
                  title={ageRatingTip(a, a.packages)}
                >
                  {formatAgeBracket(ageBracket)}
                </a>
              </dd>
            </div>
            {homepage && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>
                  {homepage === attribution?.url ? "Store page" : "Website"}
                </dt>
                <dd class={INFO_VALUE}>
                  <a href={homepage} class="link link-primary" target="_blank" rel="noopener">
                    {hostOf(homepage)}
                  </a>
                </dd>
              </div>
            )}
            {steam && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Steam</dt>
                <dd class={INFO_VALUE}>
                  <a href={steam} class="link link-primary" target="_blank" rel="noopener">
                    Get it on Steam
                  </a>
                  <span class="block text-xs text-base-content/70">
                    Wikidata lists a Linux version: check on Steam first.
                  </span>
                </dd>
              </div>
            )}
            {ways.length > 0 && (
              <div class={INFO_ROW}>
                <dt class={INFO_WORD}>Available from</dt>
                <dd class={INFO_VALUE}>
                  <button type="button" class="link link-primary" onClick$={showAllWays}>
                    {ways.length === 1 ? "1 place" : `${ways.length} places`}
                  </button>
                </dd>
              </div>
            )}
          </dl>

          {hasMoreInfo && (
            <>
              <button
                type="button"
                class="link link-primary font-semibold mt-3"
                aria-expanded={moreInfo.value}
                onClick$={() => (moreInfo.value = !moreInfo.value)}
              >
                {moreInfo.value ? "Fewer details" : "More details"}
              </button>
              {moreInfo.value && (
                <dl class="mt-2">
                  {picks.length > 0 && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Store picks</dt>
                      <dd class={INFO_VALUE}>{picks.join(", ")}</dd>
                    </div>
                  )}
                  {a.publisher && a.publisher !== a.developer && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Publisher</dt>
                      <dd class={INFO_VALUE}>{a.publisher}</dd>
                    </div>
                  )}
                  {a.languages?.length ? (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Languages</dt>
                      <dd class={INFO_VALUE}>
                        {a.languages.length > 8
                          ? `${a.languages.length} languages`
                          : a.languages.join(", ")}
                      </dd>
                    </div>
                  ) : null}
                  {facts.installsTotal !== undefined && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Installs</dt>
                      <dd class={INFO_VALUE}>
                        {compactCount(facts.installsTotal)} on Flathub
                        {facts.installsLastMonth !== undefined && (
                          <span class="block text-xs text-base-content/70">
                            {facts.installsLastMonth.toLocaleString("en")} in the last month
                          </span>
                        )}
                        {installsChart && (
                          <svg
                            viewBox={`0 0 ${CHART.width} ${CHART.height}`}
                            width={CHART.width}
                            height={CHART.height}
                            aria-label={installsChart.description}
                            class="mt-1.5 ml-auto text-primary"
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
                    </div>
                  )}
                  {facts.approxSizeBytes && installed.length > 0 && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Download size</dt>
                      <dd class={INFO_VALUE}>
                        {formatBytes(facts.approxSizeBytes)}
                        <span class="block text-xs text-base-content/70">as a Flatpak, alone</span>
                      </dd>
                    </div>
                  )}
                  {installed.length > 1 && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Installed size</dt>
                      <dd class={INFO_VALUE}>
                        <ul>
                          {installed.map((entry) => (
                            <li key={entry.group}>
                              {entry.group}: {formatBytes(entry.bytes)}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  )}
                  {accessibility.length > 0 && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Accessibility</dt>
                      <dd class={INFO_VALUE}>
                        {accessibility.join(" · ")}
                        <span class="block text-xs text-base-content/70">
                          According to the developer.
                        </span>
                      </dd>
                    </div>
                  )}
                  {devices.length > 0 && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Devices</dt>
                      <dd class={INFO_VALUE}>
                        {devices.map((badge) => badge.label).join(" · ")}
                        <span class="block text-xs text-base-content/70">
                          According to the developer.
                        </span>
                      </dd>
                    </div>
                  )}
                  {archs.length > 0 && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Processor types</dt>
                      <dd class={INFO_VALUE}>{archs.join(", ")}</dd>
                    </div>
                  )}
                  {runtimes.length > 0 && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Flatpak runtime</dt>
                      <dd class={INFO_VALUE}>{runtimes.join(", ")}</dd>
                    </div>
                  )}
                  {sandbox && (
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>
                        <a href="/docs/glossary/#sandbox" class="link">
                          Flatpak sandbox
                        </a>
                      </dt>
                      <dd class={INFO_VALUE}>
                        {sandbox.label}
                        <span class="block text-xs text-base-content/70">
                          {sandbox.explanation}
                        </span>
                        {sandbox.notes.length > 0 && (
                          <details class="mt-1">
                            <summary class="link link-primary text-xs cursor-pointer">
                              What it can access
                            </summary>
                            <ul class="text-xs text-base-content/80 mt-1 flex flex-col gap-0.5 text-left list-disc pl-4">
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
                    <div class={INFO_ROW}>
                      <dt class={INFO_WORD}>Last releases</dt>
                      <dd class={INFO_VALUE}>
                        <ul>
                          {facts.releases.map((release) => (
                            <li key={release.version}>
                              <span class="font-mono text-xs">{release.version}</span>
                              {release.date && (
                                <span class="text-base-content/70">
                                  {" "}
                                  · {formatReleaseDate(release.date)}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </>
          )}

          <p class="mt-4 text-xs text-base-content/70 flex flex-wrap gap-x-2 gap-y-1">
            {officialLinks.length > 0 && (
              <button type="button" class="link" onClick$={() => showFold("links")}>
                More links
              </button>
            )}
            <button type="button" class="link" onClick$={() => showFold("sources")}>
              Where this comes from
            </button>
            <a href={fixUrl()} class="link">
              Report a problem
            </a>
          </p>
          {attribution && (
            <p class="mt-2 text-xs text-base-content/70">
              <a href={attribution.url} class="link" target="_blank" rel="noopener">
                {attribution.text}
              </a>
            </p>
          )}
        </aside>
      </div>

      {/* Full width from here: the table of ways to install needs the room. */}
      {/* Not on a page with nothing to install: the Open button says it all. */}
      {!opens && (
        <div id="ways" class="scroll-mt-28">
          <WaysToInstall app={a} selection={selection} helper={helper} expanded={waysExpanded} />
        </div>
      )}

      {/* Forks, successors, unofficial clients, ... — catalog's
          product-families relations — then apps of the same category. A
          related app missing from the published dataset still gets a plain
          link. */}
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
              <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-3">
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

      {relatedApps.value.similar.length > 0 && (
        <section class="min-w-0">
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

      {/* What used to sit in tabs, at the foot of the page: there for who
          looks for it, out of the way for who came to install. First what
          comes from the project, then, in a block of its own, what Tuxery
          says about its own page. */}
      <section>
        <h2 class={SECTION_TITLE}>More about {a.name}</h2>

        {/* Extensions, plugins, themes, language packs, ... — never cards of their own. */}
        {a.companions && a.companions.length > 0 && (
          <div id="addons" class={[RULE, "scroll-mt-28"]}>
            <div>
              <h3 class={RULE_TITLE}>Add-ons</h3>
              <p class={RULE_SAY}>
                Extras made for {a.name}, as distributions package them. Pick a kind to see them.
              </p>
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap gap-2">
                {groupCompanions(a.companions).map(([kind, companions]) => {
                  const open = addonKind.value === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      class={[
                        "btn rounded-full gap-2 pr-3 font-semibold",
                        open ? "btn-primary" : "bg-base-100 border-base-300",
                      ]}
                      aria-expanded={open}
                      onClick$={() => (addonKind.value = open ? undefined : kind)}
                    >
                      {COMPANION_KIND_LABELS[kind]}
                      <span
                        class={[
                          "badge badge-sm font-bold",
                          open ? "bg-primary-content/20 border-0 text-primary-content" : "",
                        ]}
                      >
                        {a.companionCounts?.[kind] ?? companions.length}
                      </span>
                      <LuChevronDown
                        class={["transition-transform", open && "rotate-180"]}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
              {groupCompanions(a.companions)
                .filter(([kind]) => kind === addonKind.value)
                .map(([kind, companions]) => {
                  const total = a.companionCounts?.[kind] ?? companions.length;
                  return (
                    <div key={kind} class="mt-4">
                      {total > companions.length && (
                        <p class="text-xs text-base-content/70 mb-2">
                          The {companions.length} found in the most sources, out of {total}.
                        </p>
                      )}
                      <ul
                        class="flex flex-col gap-1 text-sm"
                        aria-label={COMPANION_KIND_LABELS[kind]}
                      >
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
                  );
                })}
            </div>
          </div>
        )}

        {(homepage || officialLinks.length > 0) && (
          <div id="links" class={[RULE, "scroll-mt-28"]}>
            <div>
              <h3 class={RULE_TITLE}>From the people who make {a.name}</h3>
              <p class={RULE_SAY}>Their own pages, outside Tuxery.</p>
            </div>
            <ul class="grid gap-x-8 gap-y-1 sm:grid-cols-2 xl:grid-cols-3 min-w-0">
              {homepage && (
                <li>
                  <a href={homepage} class={PLAIN_LINK} target="_blank" rel="noopener">
                    <LuGlobe class={PLAIN_LINK_ICON} aria-hidden="true" />
                    <span class="flex flex-col min-w-0">
                      <span class={PLAIN_LINK_WORD}>
                        {homepage === attribution?.url ? "Store page" : "Website"}
                      </span>
                      <span class="text-xs text-base-content/70 truncate">{hostOf(homepage)}</span>
                    </span>
                  </a>
                </li>
              )}
              {officialLinks.map((link) => {
                const Icon = LINK_ICONS[link.type];
                return (
                  <li key={link.type}>
                    <a href={link.href} class={PLAIN_LINK} target="_blank" rel="noopener">
                      <Icon class={PLAIN_LINK_ICON} aria-hidden="true" />
                      <span class="flex flex-col min-w-0">
                        <span class={PLAIN_LINK_WORD}>{link.label}</span>
                        <span class="text-xs text-base-content/70 truncate">
                          {hostOf(link.href)}
                        </span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div class="tinted-panel mt-6 rounded-3xl border border-primary/25 bg-primary/10 px-5 pt-5 sm:px-7 sm:pt-7">
          <div class="flex flex-col sm:flex-row items-start gap-x-4 gap-y-2 pb-5">
            <span class="badge bg-base-100 border-base-300 font-extrabold mt-1">
              <span>
                Tux<span class="text-primary">ery</span>
              </span>
            </span>
            <div>
              <h3 class="text-xl font-extrabold">About this page</h3>
              <p class="text-base-content/70 max-w-prose">
                {official && opens
                  ? `The people who make ${a.name} wrote this page themselves. It is shown here as they wrote it.`
                  : official
                    ? `${official.keptBy} keeps this page: what they wrote comes first, and Tuxery fills in the rest from public listings. Here is where it comes from, and how you can make it better.`
                    : opens
                      ? "Tuxery wrote this page by hand. Here is where it comes from, and how you can make it better."
                      : "Tuxery put this page together by itself, from public listings. Here is where it comes from, and how you can make it better."}
              </p>
            </div>
          </div>

          <div id="sources" class={[OUR_RULE, "scroll-mt-28"]}>
            <h4 class={RULE_TITLE}>Where it comes from</h4>
            <div class="min-w-0">
              {installSourcePackages.length > 0 ? (
                <p>
                  <b class="font-extrabold">
                    {installSourcePackages.length === 1
                      ? "1 listing"
                      : `${installSourcePackages.length} listings`}
                  </b>{" "}
                  from{" "}
                  <b class="font-extrabold">
                    {sourceGroups.length === 1 ? "1 place" : `${sourceGroups.length} places`}
                  </b>
                  {installSourcePackages.length > 1 && ", merged into one page"}.
                  {stats.value.generatedAt &&
                    ` Last updated ${formatReleaseDate(stats.value.generatedAt)}.`}
                </p>
              ) : (
                <p class="text-base-content/70">
                  {opens
                    ? `${official ? "From its publisher" : "Written by Tuxery"}. No store or distribution lists it.`
                    : "No source lists a package for it yet."}
                </p>
              )}
              {installSourcePackages.length > 0 && (
                <button
                  type="button"
                  class="link link-primary text-sm mt-1"
                  aria-expanded={fold.value === "sources"}
                  onClick$={() => (fold.value = fold.value === "sources" ? undefined : "sources")}
                >
                  {fold.value === "sources" ? "Hide the details" : "See the details"}
                </button>
              )}
              {fold.value === "sources" && (
                <div class="mt-3">
                  <ul class="flex flex-wrap gap-1.5" aria-label="Places">
                    {sourceGroups.map((group) => (
                      <li key={group} class="badge badge-outline bg-base-100">
                        {group}
                      </li>
                    ))}
                  </ul>
                  {confidence.length > 0 && (
                    <ul class="mt-3 flex flex-col gap-1 text-sm">
                      {confidence.map((note) => (
                        <li
                          key={note.text}
                          title={note.title}
                          class="inline-flex items-start gap-1.5"
                        >
                          {note.tone === "good" ? (
                            <LuCheck class="text-success shrink-0 mt-0.5" aria-hidden="true" />
                          ) : (
                            <LuAlertTriangle
                              class="text-warning shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                          {note.text}
                        </li>
                      ))}
                    </ul>
                  )}
                  {availableViaAll.length > 0 && (
                    <p class="mt-3 text-xs text-base-content/70">
                      Every package, all editions and versions: {availableViaAll.join(", ")}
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
                </div>
              )}
            </div>
          </div>

          <div id="improve" class={[OUR_RULE, "scroll-mt-28"]}>
            <div>
              <h4 class={RULE_TITLE}>What is missing</h4>
              {issues.length > 0 && (
                <p class={RULE_SAY}>If you know the answer, tell us: one click, one sentence.</p>
              )}
            </div>
            <div class="min-w-0">
              {issues.length > 0 ? (
                <ul>
                  {issues.map((issue) => (
                    <li key={issue.id}>
                      <a href={fixUrl(issue.field)} class={PLAIN_LINK}>
                        <LuHelpCircle class={PLAIN_LINK_ICON} aria-hidden="true" />
                        <span class="flex flex-col flex-1 min-w-0">
                          <span class={PLAIN_LINK_WORD}>{issue.title}</span>
                          <span class="text-xs text-base-content/70">{issue.detail}</span>
                        </span>
                        <span class="text-sm font-semibold text-primary whitespace-nowrap">
                          Help fix it
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p class="text-base-content/70">Nothing that we know of.</p>
              )}
              <a
                href={labelledIssuesUrl("help wanted")}
                class="link text-sm text-base-content/70 inline-block mt-2"
                target="_blank"
                rel="noopener"
              >
                Other ways to help the catalog
              </a>
            </div>
          </div>

          <div class={OUR_RULE}>
            <div>
              <h4 class={RULE_TITLE}>Something else?</h4>
              <p class={RULE_SAY}>Tell us, we read everything.</p>
            </div>
            <ul class="grid gap-x-8 gap-y-1 sm:grid-cols-2 min-w-0">
              <li>
                <a href={fixUrl()} class={PLAIN_LINK}>
                  <LuPencil class={PLAIN_LINK_ICON} aria-hidden="true" />
                  <span class="flex flex-col min-w-0">
                    <span class={PLAIN_LINK_WORD}>Report a problem</span>
                    <span class="text-xs text-base-content/70">
                      A wrong name, description, link or category
                    </span>
                  </span>
                </a>
              </li>
              <li>
                <a href={fixUrl("Icon or screenshots")} class={PLAIN_LINK}>
                  <LuImage class={PLAIN_LINK_ICON} aria-hidden="true" />
                  <span class="flex flex-col min-w-0">
                    <span class={PLAIN_LINK_WORD}>Wrong screenshot or icon?</span>
                    <span class="text-xs text-base-content/70">
                      Tell us which one and what it should be
                    </span>
                  </span>
                </a>
              </li>
              <li>
                <a
                  href={feedbackUrl({ from: location.url.pathname, kind: "other" })}
                  class={PLAIN_LINK}
                >
                  <LuFlag class={PLAIN_LINK_ICON} aria-hidden="true" />
                  <span class="flex flex-col min-w-0">
                    <span class={PLAIN_LINK_WORD}>
                      {isGame ? "Report this game" : "Report this app"}
                    </span>
                    <span class="text-xs text-base-content/70">
                      Something harmful or misleading
                    </span>
                  </span>
                </a>
              </li>
              <li>
                {official ? (
                  <span class={PLAIN_LINK}>
                    <LuBadgeCheck class={PLAIN_LINK_ICON} aria-hidden="true" />
                    <span class="flex flex-col min-w-0">
                      <span class="font-bold">Official page</span>
                      <span class="text-xs text-base-content/70">
                        {official.keptBy} keeps this page up to date
                      </span>
                    </span>
                  </span>
                ) : (
                  <a
                    href={`/claim/?app=${encodeURIComponent(a.id)}`}
                    rel="nofollow"
                    class={PLAIN_LINK}
                  >
                    <LuBadgeCheck class={PLAIN_LINK_ICON} aria-hidden="true" />
                    <span class="flex flex-col min-w-0">
                      <span class={PLAIN_LINK_WORD}>
                        {isGame ? "Is this your game?" : "Is this your app?"}
                      </span>
                      <span class="text-xs text-base-content/70">
                        Tell us and help keep this page accurate
                      </span>
                    </span>
                  </a>
                )}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <InstallHelper
        app={a}
        costs={costs}
        state={helper}
        totalWays={ways.length}
        onSeeAll$={showAllWays}
      />
      {gallery.length > 0 && <ScreenshotViewer items={gallery} appName={a.name} index={viewer} />}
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
