// Client-safe half of the catalog layer: pure types/constants only, no
// `@libsql/client` import. Components rendered on the client must import
// from here, never from `~/catalog` — that file's top-level `createClient`
// import drags the Node-only libsql driver into the client bundle, which
// breaks `pnpm build`.
//
// Mirrors `tuxery/catalog`'s dataset shape (packages/sources/src/types.ts,
// packages/curator/src/enrich/types.ts, packages/store/src/turso-client.ts's
// `apps` table). No cross-repo import (separate repos, not a monorepo), so
// this is kept in sync by hand.

import { unique } from "helpers4/array";
import { formatSize } from "helpers4/number";
import { capitalize } from "helpers4/string";
import type { CatalogBuildInfo } from "./build-info";

// One id per connector folder under catalog's packages/sources/src/ —
// `<format>-<provider>` (e.g. "deb-debian"), except appimage/slackware/
// gog/lutris, which keep a bare name (single format+provider today, or,
// for gog/lutris, no package format at all). `appimage-manual` is a
// deliberate exception: the original `appimage` keeps its historical bare
// name instead of becoming `appimage-github` now that a second AppImage
// source exists.
export type PackageSourceId =
  | "flatpak-flathub"
  | "flatpak-appcenter"
  | "snap-snapcraft"
  | "appimage"
  | "appimage-manual"
  | "appimagehub"
  | "pacman-aur"
  | "deb-debian"
  | "deb-ubuntu"
  | "rpm-fedora"
  | "pacman-arch"
  | "nix-nixpkgs"
  | "rpm-opensuse"
  | "rpm-rpmfusion"
  | "apk-alpine"
  | "xbps-void"
  | "slackware"
  | "slackbuilds"
  | "eopkg-solus"
  | "ebuild-gentoo"
  | "deb-mint"
  | "deb-popos"
  | "deb-deepin"
  | "deb-mxlinux"
  | "gog"
  | "lutris"
  | "github-releases"
  | "vendor-repos"
  | "brew-homebrew"
  | "guix";

export const SOURCE_LABELS: Record<PackageSourceId, string> = {
  "flatpak-flathub": "Flathub (Flatpak)",
  "flatpak-appcenter": "elementary AppCenter (Flatpak)",
  "snap-snapcraft": "Snap Store",
  appimage: "AppImage",
  "appimage-manual": "AppImage (direct download)",
  appimagehub: "AppImageHub",
  "pacman-aur": "AUR",
  "deb-debian": "Debian",
  "deb-ubuntu": "Ubuntu",
  "rpm-fedora": "Fedora",
  "pacman-arch": "Arch Linux",
  "nix-nixpkgs": "Nixpkgs",
  "rpm-opensuse": "openSUSE",
  "rpm-rpmfusion": "RPM Fusion",
  "apk-alpine": "Alpine Linux",
  "xbps-void": "Void Linux",
  slackware: "Slackware",
  slackbuilds: "SlackBuilds.org",
  "eopkg-solus": "Solus",
  "ebuild-gentoo": "Gentoo",
  "deb-mint": "Linux Mint",
  "deb-popos": "Pop!_OS",
  "deb-deepin": "Deepin",
  "deb-mxlinux": "MX Linux",
  gog: "GOG",
  lutris: "Lutris",
  "github-releases": "GitHub Releases",
  "vendor-repos": "Vendor apt repository",
  "brew-homebrew": "Homebrew",
  guix: "Guix",
};

/** Every known source, in a fixed order. Derived from `SOURCE_LABELS` so it can never drift out of sync with `PackageSourceId`. */
export const ALL_PACKAGE_SOURCE_IDS = Object.keys(SOURCE_LABELS) as PackageSourceId[];

/**
 * A platform/distro identity, one step coarser than `PackageSourceId` —
 * "Flatpak" regardless of remote (Flathub vs. elementary AppCenter),
 * "AppImage" regardless of feed (community vs. the hand-curated manual
 * seed), "Arch Linux" regardless of repo (AUR vs. official core/extra),
 * "Fedora" including its RPM Fusion addon repo,
 * "Slackware" including SlackBuilds.org. Everything else is
 * already one source per platform, so it's a 1:1 passthrough. Powers the
 * app-card dot-map (`components/app-card`) — one square per platform a
 * user would actually think of as distinct, not one per packaging
 * backend variant.
 */
export const SOURCE_GROUP_MEMBERS: Record<string, PackageSourceId[]> = {
  Flatpak: ["flatpak-flathub", "flatpak-appcenter"],
  Snap: ["snap-snapcraft"],
  AppImage: ["appimage", "appimage-manual", "appimagehub"],
  "Arch Linux": ["pacman-aur", "pacman-arch"],
  Debian: ["deb-debian"],
  Ubuntu: ["deb-ubuntu"],
  Fedora: ["rpm-fedora", "rpm-rpmfusion"],
  openSUSE: ["rpm-opensuse"],
  "Alpine Linux": ["apk-alpine"],
  "Void Linux": ["xbps-void"],
  Slackware: ["slackware", "slackbuilds"],
  Solus: ["eopkg-solus"],
  Gentoo: ["ebuild-gentoo"],
  Nixpkgs: ["nix-nixpkgs"],
  Guix: ["guix"],
  "Linux Mint": ["deb-mint"],
  "Pop!_OS": ["deb-popos"],
  Deepin: ["deb-deepin"],
  "MX Linux": ["deb-mxlinux"],
  GOG: ["gog"],
  Lutris: ["lutris"],
  "GitHub Releases": ["github-releases"],
  Homebrew: ["brew-homebrew"],
};

/** Every source group, in a fixed order — see `SOURCE_GROUP_MEMBERS`. */
export const ALL_SOURCE_GROUPS = Object.keys(SOURCE_GROUP_MEMBERS);

/** See `CatalogApp.screenshotsOrigin`. `source` is any catalog source id, the metadata-only ones included (`deb-debian-appstream`). */
export type ScreenshotsOrigin = { source: string } | { page: string; automatic?: true };

/** What a publisher page says about itself (catalog's `PublisherPageInfo`): the site reads who wrote it. */
export interface PublisherPageInfo {
  /** The software's own publisher, or Tuxery correcting a page nobody claimed. */
  writtenBy: "publisher" | "tuxery";
}

export interface SourcedPackage {
  source: PackageSourceId;
  name: string;
  description: string;
  version: string;
  appId?: string;
  iconFilename?: string;
  /** The product's parallel line this package belongs to (`esr`, `devedition`, `17`) — see catalog's docs/product-families.md. Absent: the default line. */
  track?: string;
  /** How mature this build is. Absent: stable. */
  risk?: Risk;
  /** Technical variants of the same release (`bin`, `appimage`, a patch set, `locale:de`, a Lutris installer label). */
  flavors?: string[];
  /** Who built the binaries — a trust hint, never a choice. Absent: unknown. */
  provenance?: Provenance;
  /** Datasets published before product families carried one overloaded word here instead of `track`/`risk`/`flavors` — still read so an older dataset keeps rendering. */
  channel?: string;
  homepage?: string;
  /** The license as this source publishes it — the docs' per-source comparison shows it next to the merged one. */
  license?: string;
  /** This listing's own download size and newest changelog, when its source has them (Flathub today) — see `buildFacts`. */
  approxSizeBytes?: number;
  /** Installed size in bytes as this source's package manager reports it (distro packages; not comparable to `approxSizeBytes`, a Flatpak's download without its runtime) — see `tuxery/catalog`'s `SourcedPackage.installedSizeBytes`. */
  installedSizeBytes?: number;
  /** The Flatpak runtime, `<id>//<branch>` (`org.gnome.Platform//51`) — Flathub and AppCenter only; see `tuxery/catalog`'s `SourcedPackage.runtime`. */
  runtime?: string;
  /** CPU architecture, when this source lists one per package (`x86_64`, `aarch64`) — see `tuxery/catalog`'s `SourcedPackage.arch`. */
  arch?: string;
  changelog?: string;
  /** A crowd rating from this specific source, when it has one — see `tuxery/catalog`'s `SourcedPackage.rating` doc comment for which sources populate this. */
  rating?: { average: number; count: number };
  /** This source's own content rating and the minimum age it implies — see `tuxery/catalog`'s `SourcedPackage.ageRating`. */
  ageRating?: { system: string; value: string; minAge: number };
  /** Upstream store collections this specific package appears in — see `tuxery/catalog`'s `SourcedPackage.storeCollections` doc comment. Today only Flathub populates `"verified"` (developer-identity-verified) here; no other source has an equivalent signal. */
  storeCollections?: string[];
  /** Outside reviews of this package's recipe, one per checker — see `tuxery/catalog`'s `PackageCheck`. VAUR's review of AUR recipes only today. Absent: nobody checked it, which says nothing either way. */
  checks?: PackageCheck[];
  /** Set on a publisher page only (catalog's `tuxery` source) — see `PublisherPageInfo` and `publisher-page.ts`. */
  page?: PublisherPageInfo;
}

/** Who ran a `PackageCheck`. */
export type PackageCheckerId = "vaur";

/** `safe`/`unsafe`: the checker's published verdict, confirmed by a human. `held`: an automated verdict still waiting for that human review. `unsafe` isn't always dangerous (a recipe that no longer builds is listed there too): `score` and `findings` say which. */
export type PackageCheckStatus = "safe" | "unsafe" | "held";

/** One checker's review of one package at one version — mirrors `tuxery/catalog`'s `PackageCheck`. */
export interface PackageCheck {
  checker: PackageCheckerId;
  /** The version the checker reviewed, comparable with `SourcedPackage.version`. Kept when the package has moved on since. */
  version?: string;
  status: PackageCheckStatus;
  /** The checker's danger score (VAUR: 1 to 10). */
  score?: number;
  /** Who or what ran the review, as the checker names them. */
  reviewedBy?: string[];
  /** What the review found, one plain sentence each, as the checker wrote them. */
  findings?: string[];
  /** The checker's own page for this package — the attribution link. */
  url: string;
}

export type Risk = "candidate" | "beta" | "nightly" | "git";

export type Provenance = "upstream" | "distro" | "community-repack" | "community-patched";

export type CompanionKind =
  | "extension"
  | "plugin"
  | "theme"
  | "localization"
  | "data"
  | "native-host"
  | "config"
  /** A separately packaged part of the product itself (its -data, -server or -relay package). */
  | "component";

/** Something that adds to a product (extension, plugin, theme, language pack, ...) — listed on its page, never a card of its own. */
export interface Companion {
  name: string;
  kind: CompanionKind;
  description: string;
  packages: { source: PackageSourceId; name: string }[];
}

export type RelationType = "forkOf" | "replaces" | "wrapperOf" | "partOf" | "toolFor";

/** A link to another product, from this product's side: `outgoing` reads "this <type> app", `incoming` "app <type> this". */
export interface Relation {
  type: RelationType;
  direction: "outgoing" | "incoming";
  app: { id: string; name: string };
  origin: "formal" | "curated";
}

export interface CatalogApp {
  id: string;
  name: string;
  shortDescription: string;
  homepage?: string;
  /** The project's own links beyond `homepage` (bug tracker, source code, donations...) — see `tuxery/catalog`'s `CatalogApp.links`. */
  links?: import("~/project-links").ProjectLinks;
  /** The project's releases, newest first (version and date) — see `tuxery/catalog`'s `CatalogApp.releases`. */
  releases?: import("~/app-facts").ReleaseEntry[];
  packages: SourcedPackage[];
  /** "gui" when the catalog has positive evidence of a launchable GUI app — never "cli" by default, see `tuxery/catalog`'s `CatalogApp.kind` doc comment. */
  kind?: "gui";
  /** "game" when the catalog has positive evidence of being a game — never assumed "app" by default, see `tuxery/catalog`'s `CatalogApp.contentType` doc comment. */
  contentType?: "game";
  iconUrl?: string;
  longDescription?: string;
  /** Always a real label, "To Classify" at worst — see `tuxery/catalog`'s `CatalogApp.category` doc comment. */
  category: string;
  /** The second level of the category tree (catalog's `subcategory`), when the category has one and a rule recognized the product. */
  subcategory?: string;
  developer?: string;
  publisher?: string;
  license?: string;
  /** `license` as an SPDX expression, when the catalog could map it without guessing — see `tuxery/catalog`'s `toSpdxExpression`. */
  licenseSpdx?: string;
  /** The catalog's verdict on `license`: `unknown` when it can't tell, `undefined` on a dataset published before it existed (fall back to `classifyLicense`). */
  licenseKind?: "free" | "proprietary" | "unknown";
  /** Date of the newest release the app's AppStream metadata lists (Flathub and AppCenter only today) — see `tuxery/catalog`'s `CatalogApp.lastUpdated`. */
  lastUpdated?: string;
  /** Flathub's own install counts — all time and the last 7 days — for the app's Flathub package only, never all Linux users. */
  installsTotal?: number;
  installsLast7Days?: number;
  /** Flathub's installs over the last month, and one count per day for (up to) the last 30 days, oldest first — see `tuxery/catalog`'s `CatalogApp.installsDaily`. */
  installsLastMonth?: number;
  installsDaily?: number[];
  /** Deterministic signals on how far the sources agree (corroboration, name or license disagreement, a hand-checked match) — see `tuxery/catalog`'s `CatalogApp.dataConfidence`. Absent on a dataset published before it existed. */
  dataConfidence?: import("~/app-facts").DataConfidence;
  languages?: string[];
  approxSizeBytes?: number;
  screenshots?: string[];
  /** Where `screenshots` come from: a catalog source's own set, or a page of the project found for an app that had none (`automatic` while nobody has looked at what an AI model found) — see `tuxery/catalog`'s `CatalogApp.screenshotsOrigin` and `~/screenshot-credit`. Absent on a dataset published before it existed. */
  screenshotsOrigin?: ScreenshotsOrigin;
  videos?: string[];
  rating?: { average: number; count: number };
  /** Trending/popularity signal (0-1), when at least one source has one — see `tuxery/catalog`'s `CatalogApp.popularity` doc comment. */
  popularity?: number;
  reviews?: Array<{ author: string; text: string; rating: number }>;
  features?: string[];
  changelog?: string;
  requirements?: string;
  permissions?: string[];
  /** Brand colors per color scheme (`#rrggbb`), AppStream's `<branding>` — see `CatalogApp.brandColors`. Never used as is: `~/brand-colors` checks their format first. */
  brandColors?: { light?: string; dark?: string };
  /** AppStream kudos as the developer states them — see `CatalogApp.kudos` and `~/accessibility-hints`. */
  kudos?: string[];
  ageRating?: { system: string; value: string };
  /** `ageRating`'s age rounded up to a bracket (`AGE_BRACKETS`), absent when unrated — see `tuxery/catalog`'s `CatalogApp.ageBracket` and docs/age-ratings.md. Also absent on a dataset published before it: `appAgeBracket` then rounds `ageRating` itself. */
  ageBracket?: AgeBracket;
  aiFeatures?: boolean;
  inAppPurchases?: boolean;
  gdprCompliant?: boolean;
  editorialTags?: string[];
  /** Upstream store collections this app appears in (Flathub's verified/recently-added/recently-updated, Snapcraft's featured) — see `tuxery/catalog`'s `CatalogApp.storeCollections` doc comment. Distinct from `editorialTags` above (Tuxery's own manual curation). */
  storeCollections?: string[];
  /** Software-suite membership — see `tuxery/catalog`'s `CatalogApp.suite` doc comment. */
  suite?: {
    id: string;
    name: string;
    role: "main" | "component";
    components?: { id: string; name: string }[];
    mainApp?: { id: string; name: string };
  };
  /** Known packaging-format compatibility issues, each scoped to the specific `source` (a `PackageSourceId`) it affects — see `tuxery/catalog`'s `CatalogApp.compatibilityWarnings` doc comment. Rendered inline next to that source's row in the install drawer, not as a separate app-level banner. */
  compatibilityWarnings?: {
    source: PackageSourceId;
    severity: "warning" | "info";
    issue: string;
    fix?: string;
  }[];
  /** At most 100 per kind — `companionCounts` has the full numbers. */
  companions?: Companion[];
  companionCounts?: Partial<Record<CompanionKind, number>>;
  relations?: Relation[];
}

const RISK_LABELS: Record<Risk, string> = {
  candidate: "Candidate",
  beta: "Beta",
  nightly: "Nightly",
  git: "Git",
};

const TRACK_LABELS: Record<string, string> = {
  esr: "ESR",
  lts: "LTS",
  devedition: "Developer Edition",
};

const FLAVOR_LABELS: Record<string, string> = { appimage: "AppImage" };

function flavorLabel(flavor: string): string {
  if (flavor.startsWith("locale:")) return flavor.slice("locale:".length);
  return FLAVOR_LABELS[flavor] ?? capitalize(flavor, { lowercaseRest: false });
}

/** Display name of a track ("ESR", "Developer Edition", "LTS-22"); the default track is "Standard". */
export function trackLabel(track: string | undefined): string {
  if (!track) return "Standard";
  return TRACK_LABELS[track] ?? capitalize(track, { lowercaseRest: false });
}

/** Display name of a risk; no risk is "Stable". */
export function riskLabel(risk: Risk | undefined): string {
  return risk ? RISK_LABELS[risk] : "Stable";
}

type BuildFields = Pick<SourcedPackage, "track" | "risk" | "flavors" | "channel">;

/** Whether a package is its product's default build: default track, stable, no flavor (or, on an older dataset, no channel / "stable"). */
export function isDefaultBuild(pkg: BuildFields): boolean {
  if (pkg.track || pkg.risk || pkg.flavors?.length) return false;
  return !pkg.channel || pkg.channel.toLowerCase() === "stable";
}

/**
 * Human label for one build of a product — its track, risk and flavors
 * ("ESR · Bin", "Nightly", "Vaapi"), or "Stable" for the default build.
 * Reads an older dataset's single `channel` word the way it always did.
 */
export function buildLabel(pkg: BuildFields): string {
  if (isDefaultBuild(pkg)) return "Stable";
  if (!pkg.track && !pkg.risk && !pkg.flavors?.length) {
    return capitalize(pkg.channel ?? "", { lowercaseRest: false });
  }
  return [
    pkg.track ? trackLabel(pkg.track) : "",
    pkg.risk ? riskLabel(pkg.risk) : "",
    ...(pkg.flavors ?? []).map(flavorLabel),
  ]
    .filter(Boolean)
    .join(" · ");
}

const PROVENANCE_LABELS: Record<Provenance, string> = {
  upstream: "Official build",
  distro: "Distribution build",
  "community-repack": "Community repack",
  "community-patched": "Community build, patched",
};

const PROVENANCE_TIPS: Record<Provenance, string> = {
  upstream: "Built by the project itself",
  distro: "Rebuilt from source by the distribution",
  "community-repack": "The project's own program, repackaged by a community member",
  "community-patched": "Built by a community member with extra changes",
};

/** Short label and longer explanation for who built a package, when known. */
export function provenanceInfo(
  provenance: Provenance | undefined,
): { label: string; tip: string } | undefined {
  return provenance
    ? { label: PROVENANCE_LABELS[provenance], tip: PROVENANCE_TIPS[provenance] }
    : undefined;
}

/** Whether this specific package is from a developer-identity-verified listing — today only ever true for a `flatpak-flathub` package carrying Flathub's own "verified" collection tag. */
export function isVerifiedPackage(pkg: { storeCollections?: string[] }): boolean {
  return pkg.storeCollections?.includes("verified") ?? false;
}

/** Every distinct source with at least one verified package — see `isVerifiedPackage`. Used both server-side (`AppSummary.verifiedSources`) and client-side (the detail page, from its own full `packages`). */
export function verifiedSourcesOf(
  packages: { source: PackageSourceId; storeCollections?: string[] }[],
): PackageSourceId[] {
  return unique(packages.filter(isVerifiedPackage).map((pkg) => pkg.source));
}

/** An app's release lines as the product page names them: each edition (catalog's tracks) with its own versions (risks), and the other builds (flavors) — see docs/product-families.md and the glossary. */
export interface ReleaseLines {
  editions: { name: string; versions: string[] }[];
  otherBuilds: string[];
}

/** `ReleaseLines` from a set of packages, each list deduplicated, labels as the pickers show them ("Standard", "ESR"; "Stable", "Nightly"; "Bin", "AppImage"). */
export function summarizeReleaseLines(packages: BuildFields[]): ReleaseLines {
  return {
    editions: unique(packages.map((pkg) => trackLabel(pkg.track))).map((name) => ({
      name,
      versions: unique(
        packages.filter((pkg) => trackLabel(pkg.track) === name).map((pkg) => riskLabel(pkg.risk)),
      ),
    })),
    otherBuilds: unique(
      packages.flatMap((pkg) => (pkg.flavors ?? []).map((flavor) => flavorLabel(flavor))),
    ),
  };
}

/** Every distinct build across a set of packages (see `buildLabel`) — `BuildCount`'s tooltip, on both a `CatalogApp`'s full `packages` and an `AppSummary`'s already-summarized `builds`. Deduplicated: an app with a dozen native-distro packages, all the default build, has exactly one entry here. */
export function summarizeBuilds(packages: BuildFields[]): string[] {
  return unique(packages.map(buildLabel));
}

/**
 * Whether a package comes from a source you install from. The catalog also
 * ships packages from sources that only add metadata to apps listed
 * elsewhere — the distributions' AppStream files (`deb-debian-appstream`,
 * `rpm-fedora-appstream`, ...) — which have no `SOURCE_LABELS` entry and
 * must not be listed as a way to get the app (they rendered as empty
 * items in "Available via").
 */
export function isInstallSource(source: string): source is PackageSourceId {
  return Object.hasOwn(SOURCE_LABELS, source);
}

/** Every distinct way to get an app, as labels ("Flathub (Flatpak)", "AUR (Git build)"), in first-seen order — one per source and build, however many packages share it (Nixpkgs ships several attribute paths of one build), metadata-only sources left out. */
export function availableViaLabels(
  packages: ({ source: PackageSourceId } & BuildFields)[],
): string[] {
  return unique(packages.filter((pkg) => isInstallSource(pkg.source)).map(formatSourceLabel));
}

/** Human label for a package's own source, e.g. "Flathub (Flatpak)", or "AUR (Git build)" for a build other than the default one. */
export function formatSourceLabel(pkg: { source: PackageSourceId } & BuildFields): string {
  const label = SOURCE_LABELS[pkg.source];
  return isDefaultBuild(pkg) ? label : `${label} (${buildLabel(pkg)} build)`;
}

/** The brackets catalog files rated products under, PEGI's: 3 is all ages. Pinned by store-contract.json's `ageBrackets.values`. */
export const AGE_BRACKETS = [3, 7, 12, 16, 18] as const;
export type AgeBracket = (typeof AGE_BRACKETS)[number];

/** The "Suitable for" ages /browse filters by (`age_bracket <= ?`): 18 isn't one, being every rated product. Pinned by store-contract.json's `ageBrackets.filters`. */
export const AGE_FILTERS = [3, 7, 12, 16] as const;
export type AgeFilter = (typeof AGE_FILTERS)[number];

/** A `?age=` value as one of `AGE_FILTERS`, `undefined` for anything else (no filter). */
export function parseAgeFilter(value: unknown): AgeFilter | undefined {
  const age = typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : value;
  return AGE_FILTERS.find((filter) => filter === age);
}

/** A minimum age (in years) rounded up to its bracket, catalog's own rule (`ageBracket`); `undefined` when it isn't a number. */
export function bracketForMinAge(value: string | undefined): AgeBracket | undefined {
  const age = value === undefined || value.trim() === "" ? Number.NaN : Number(value);
  if (!Number.isFinite(age) || age < 0) return undefined;
  return AGE_BRACKETS.find((bracket) => age <= bracket) ?? 18;
}

/** The product's bracket: catalog's column, else (an older dataset) its age rounded the same way; `undefined` when unrated. */
export function appAgeBracket(
  app: Pick<CatalogApp, "ageBracket" | "ageRating">,
): AgeBracket | undefined {
  return app.ageBracket ?? bracketForMinAge(app.ageRating?.value);
}

/** A bracket as a badge or a filter option: "All ages" for 3, otherwise "12+"; "Unrated" when no source rates the product. */
export function formatAgeBracket(bracket: AgeBracket | undefined): string {
  if (bracket === undefined) return "Unrated";
  return bracket === 3 ? "All ages" : `${bracket}+`;
}

/** An age on the unified scale, for a source's own detail: "All ages" for 0, otherwise "12+". `value` is a minimum age in years. */
export function formatMinAge(value: string): string {
  return Number(value) === 0 ? "All ages" : `${Number(value)}+`;
}

export interface SourceAgeRating {
  label: string;
  detail: string;
}

/** Where a rating came from: a store or distro's name, "Debian AppStream" for the AppStream feeds that have no install label of their own. */
function ageSourceLabel(source: string): string {
  const base = source.replace(/-appstream$/, "");
  const name = Object.hasOwn(SOURCE_LABELS, base) ? SOURCE_LABELS[base as PackageSourceId] : base;
  return base === source ? name : `${name} AppStream`;
}

/**
 * One row per source that rated the app, for the age badge's tooltip:
 * what the source said in its own system ("OARS moderate, 10+", "PEGI 16")
 * next to the unified minimum age. A source appearing with the same
 * rating several times (one per build) is listed once.
 */
export function summarizeAgeRatings(
  packages: { source: string; ageRating?: { system: string; value: string; minAge: number } }[],
): SourceAgeRating[] {
  const rows = packages.flatMap(({ source, ageRating }) =>
    ageRating
      ? [
          {
            label: ageSourceLabel(source),
            detail:
              ageRating.system === "OARS"
                ? `OARS ${ageRating.value}, ${formatMinAge(String(ageRating.minAge))}`
                : `${ageRating.system} ${ageRating.value}`,
          },
        ]
      : [],
  );
  return rows.filter(
    (row, i) => rows.findIndex((r) => r.label === row.label && r.detail === row.detail) === i,
  );
}

/**
 * The age badge's tooltip: the bracket and the age it rounds up, then
 * what each source said (several lines, as the native tooltip shows
 * them). An unrated product says so, and that unrated isn't all ages.
 */
export function ageRatingTip(
  app: Pick<CatalogApp, "ageBracket" | "ageRating">,
  packages: Parameters<typeof summarizeAgeRatings>[0],
): string {
  const bracket = appAgeBracket(app);
  const value = app.ageRating?.value;
  if (bracket === undefined || value === undefined) {
    return "Unrated: no source rates this app's content, which doesn't make it suitable for all ages.";
  }
  const minAge = formatMinAge(value);
  // Set by hand in the catalog, for adult content no source rated (its docs/age-ratings.md).
  const byTuxery = app.ageRating?.system === "tuxery";
  const head = byTuxery
    ? `Suitable for: ${minAge}. Set by Tuxery, from what the app says about itself.`
    : minAge === formatAgeBracket(bracket)
      ? `Suitable for: ${minAge} (the strictest of the sources)`
      : `Suitable for: ${formatAgeBracket(bracket)} (minimum age ${minAge}, the strictest of the sources, rounded up)`;
  const rows = summarizeAgeRatings(packages).map((row) => `${row.label}: ${row.detail}`);
  return [head, ...rows].join("\n");
}

export interface SourceRating {
  label: string;
  average: number;
  count: number;
}

/** Sources whose `rating` is ODRS's (odrs.gnome.org) rather than the source's own. */
type OdrsSource = "flatpak-flathub" | "flatpak-appcenter";
/** Store names in the ODRS row ("ODRS (Flathub)"), without the "(Flatpak)" the source labels carry. */
const ODRS_STORE_NAMES: Record<OdrsSource, string> = {
  "flatpak-flathub": "Flathub",
  "flatpak-appcenter": "elementary AppCenter",
};
const ODRS_RATED: ReadonlySet<PackageSourceId> = new Set(
  Object.keys(ODRS_STORE_NAMES) as OdrsSource[],
);

/**
 * One row per package that carries its own crowd rating, formatted for `UnifiedRating`'s per-source breakdown — on both a `CatalogApp`'s full `packages` and (via `AppSummary.ratingsBySource`) an already-summarized listing row.
 *
 * Flathub and AppCenter both carry GNOME's ODRS rating, the same votes, so
 * they share one row, credited to ODRS as its maintainer asked
 * (2026-11-09), with the figure that has the most votes.
 */
export function summarizeRatingsBySource(packages: SourcedPackage[]): SourceRating[] {
  const rated = packages.filter(
    (pkg): pkg is SourcedPackage & { rating: { average: number; count: number } } =>
      Boolean(pkg.rating),
  );
  const odrs = rated.filter((pkg) => ODRS_RATED.has(pkg.source));
  const rows: SourceRating[] = rated
    .filter((pkg) => !ODRS_RATED.has(pkg.source))
    .map((pkg) => ({
      label: formatSourceLabel(pkg),
      average: pkg.rating.average,
      count: pkg.rating.count,
    }));
  if (odrs.length === 0) return rows;

  const best = odrs.reduce((a, b) => (b.rating.count > a.rating.count ? b : a));
  const stores = unique(odrs.map((pkg) => ODRS_STORE_NAMES[pkg.source as OdrsSource]));
  return [
    {
      label: `ODRS (${stores.join(" and ")})`,
      average: best.rating.average,
      count: best.rating.count,
    },
    ...rows,
  ];
}

/**
 * The subset of `CatalogApp` a search result card needs — cheap to select
 * and stream in bulk, unlike the full row. `sources` is deduplicated by
 * source id (a merged app can carry two packages from the same source,
 * e.g. AUR's official + `-git` build); `builds` describes the distinct
 * builds across that same underlying `packages` list — not derivable
 * from `sources` alone, so carried separately for `BuildCount`'s
 * badge/tooltip. `ratingsBySource` is the same "per-package breakdown"
 * data `UnifiedRating`'s tooltip needs — free to derive from
 * `packages_json`, already selected for `sources`/`builds` above.
 */
export interface AppSummary {
  id: string;
  name: string;
  shortDescription: string;
  iconUrl?: string;
  kind?: "gui";
  contentType?: "game";
  /** Always a real label, "To Classify" at worst — see `tuxery/catalog`'s `CatalogApp.category` doc comment. */
  category: string;
  rating?: { average: number; count: number };
  ratingsBySource: SourceRating[];
  sources: PackageSourceId[];
  builds: string[];
  /** Editions, versions and other builds, for `BuildCount` — see `summarizeReleaseLines`. */
  releaseLines: ReleaseLines;
  /** Which of `sources` has at least one verified package — see `verifiedSourcesOf`. Almost always `[]` or `["flatpak-flathub"]` today, no other source has an equivalent signal. */
  verifiedSources: PackageSourceId[];
}

export interface CatalogStats {
  total: number;
  generatedAt: string;
  /** Which catalog commit built the data and how old its sources are — `undefined` until a publish carrying `meta.buildInfo` has run. */
  buildInfo?: CatalogBuildInfo;
}

export const EMPTY_STATS: CatalogStats = { total: 0, generatedAt: "" };

export const BROWSE_PAGE_SIZE = 30;

export interface BrowseResult {
  apps: AppSummary[];
  total: number;
  /** `total` is a lower bound: a free-text search stops counting past it, so there are more matches than that (shown as "1,000+"). */
  totalCapped?: boolean;
  /** Whether the dataset supports the "free software only" filter (catalog's `license_kind`) — /browse only offers it then. */
  freeFilter?: boolean;
  /** Whether the dataset supports the "Suitable for" age filter (catalog's `age_bracket`) — /browse only offers it then. */
  ageFilter?: boolean;
  /** The free-text query had no word long enough to look up (`~/search-fts`'s `SEARCH_MIN_WORD_LENGTH`): nothing was searched, and /browse says so instead of "no apps found". */
  queryTooShort?: boolean;
  /** No app has every word of the query: these have at least one of them. */
  matchedAny?: boolean;
  /** The query matched nothing, and these are the results for this close well-known name instead ("firefx": "Firefox"). */
  correctedQuery?: string;
}

export function formatBytes(bytes: number): string {
  return formatSize(bytes, { unitSeparator: " ", integerBelowFirstUnit: true });
}
