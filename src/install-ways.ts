// The ways to get one edition and version of a product, as the product page
// shows them: one per source (Flathub, the Snap Store, Fedora, the AUR...),
// which of them fit the visitor's system, which one the page puts forward,
// and what its main button does. Pure, unit-tested in install-ways.spec.ts.

import {
  ALL_SOURCE_GROUPS,
  isDefaultBuild,
  SOURCE_GROUP_MEMBERS,
  SOURCE_LABELS,
  type PackageSourceId,
  type SourcedPackage,
} from "~/catalog-types";
import {
  INSTALL_METHODS,
  installCommand,
  installDeepLink,
  installWebsiteLink,
  type InstallMethod,
} from "~/install-methods";
import {
  readyFormats,
  recommendedGroup,
  recommendInstallOption,
  type InstallRecommendation,
} from "~/install-recommendation";
import {
  nativeGroupIds,
  preferredGroupIds,
  recommendedGroupIds,
  type OsCatalogEntry,
} from "~/os-catalog";
import { httpUrl } from "~/safe-url";
import {
  CROSS_DISTRO_GROUP_IDS,
  isGroupEffectivelyShown,
  isRepoEffectivelyActivated,
  type InstallFormatGroup,
} from "~/settings";

export interface InstallWay {
  /** One way per source: its id is the key. */
  id: PackageSourceId;
  /** The platform it belongs to: "Flatpak", "Arch Linux". */
  group: string;
  /** The place by its own name: "Flathub", "Snap Store", "Fedora", "AUR". */
  label: string;
  /** The package the buttons act on: the default build when the source has several. */
  pkg: SourcedPackage;
  /** The source's other builds of the same edition and version (the AUR's `-bin` and `-git`). */
  otherBuilds: SourcedPackage[];
  /** Works on any distribution (Flatpak, Snap, AppImage...) rather than on one. */
  crossDistro: boolean;
  /** What to paste in a terminal. */
  command?: string;
  /** Starts the install from the browser: `appstream://`, `snap://`, `apt:`. */
  deepLink?: string;
  /** The deep link only says whether it worked through a hidden frame (Snap). */
  deepLinkNeedsFrame: boolean;
  /** A web page that is the way to get it, for a source with no command (AppImage, GOG, Lutris). */
  page?: string;
  /** The source's own page about the package, when it isn't the button already. */
  websiteLink?: { url: string; label: string };
  /** What has to be done once before this source works at all. */
  setup?: InstallMethod["setup"];
  /** The setting that remembers `setup` is done. */
  setupId?: string;
  /** A credit the source requires next to its link. */
  attribution?: string;
  /** Runs apart from the rest of the system. */
  sandboxed: boolean;
  /** What this kind of source is good for, in one sentence. */
  pros: string;
}

/**
 * The settings leaf whose "done" flag governs each source's one-time setup
 * (see `~/settings`): only the sources precise enough to know which package
 * needs it.
 */
const SETUP_IDS: Partial<Record<PackageSourceId, string>> = {
  "flatpak-flathub": "flathub",
  "flatpak-appcenter": "elementary-appcenter",
  "snap-snapcraft": "snap-store",
  appimage: "appimage-integration",
  "appimage-manual": "appimage-integration",
  appimagehub: "appimage-integration",
  "pacman-aur": "arch-aur",
  "rpm-rpmfusion": "rpmfusion",
  slackbuilds: "slackbuilds",
};

/** A source by the name people use for the place, where its install label says something else. */
const PLACE_LABELS: Partial<Record<PackageSourceId, string>> = {
  appimage: "AppImage",
  "appimage-manual": "AppImage",
  "vendor-repos": "The publisher's own repository",
};

const PROS: Partial<Record<PackageSourceId, string>> = {
  "flatpak-flathub": "The same app on every distribution, kept apart from the rest of your system.",
  "flatpak-appcenter":
    "The same app on every distribution, kept apart from the rest of your system.",
  "snap-snapcraft": "Works on most distributions and updates by itself.",
  appimage: "One file to download and run. You update it yourself.",
  "appimage-manual": "One file to download and run. You update it yourself.",
  appimagehub: "One file to download and run. You update it yourself.",
  "pacman-aur": "Built on your computer from a recipe written by Arch users, not by Arch itself.",
  "rpm-rpmfusion": "From RPM Fusion, an extra software source for Fedora run by volunteers.",
  slackbuilds:
    "Built on your computer from a recipe written by Slackware users, not by Slackware itself.",
  // `guix install` goes to the user's own profile, which a system update leaves alone.
  guix: "It comes from Guix itself. Run guix upgrade to update it.",
  gog: "From GOG's shop: you download the game and keep it.",
  lutris: "Lutris sets the game up for you with a ready-made script.",
  "github-releases": "A download from the developers' own release page.",
  "brew-homebrew": "Recent versions, installed apart from your system's own software.",
  "vendor-repos": "Straight from the publisher: updates arrive as soon as they are released.",
};

function groupOf(source: PackageSourceId): string {
  return ALL_SOURCE_GROUPS.find((group) => SOURCE_GROUP_MEMBERS[group]?.includes(source)) ?? "";
}

function rank(order: readonly PackageSourceId[], source: PackageSourceId): number {
  const index = order.indexOf(source);
  return index === -1 ? order.length : index;
}

function placeLabel(source: PackageSourceId): string {
  // "Flathub (Flatpak)" is an install label: the place is "Flathub".
  return PLACE_LABELS[source] ?? SOURCE_LABELS[source].replace(/ \(.*\)$/, "");
}

/**
 * The ways to get the packages of one edition and version, one per source,
 * in the platforms' fixed order. Sources that only add details to an app
 * (the distributions' AppStream feeds) aren't ways to get it.
 */
export function installWays(
  packages: readonly SourcedPackage[],
  appHomepage?: string,
): InstallWay[] {
  const bySource = new Map<PackageSourceId, SourcedPackage[]>();
  for (const pkg of packages) {
    if (!Object.hasOwn(INSTALL_METHODS, pkg.source)) continue;
    bySource.set(pkg.source, [...(bySource.get(pkg.source) ?? []), pkg]);
  }
  const order = ALL_SOURCE_GROUPS.flatMap((group) => SOURCE_GROUP_MEMBERS[group] ?? []);
  return (
    [...bySource.entries()]
      // A source outside every platform (a publisher's own repository) goes last.
      .toSorted(([a], [b]) => rank(order, a) - rank(order, b))
      .map(([source, builds]) => {
        const pkg = builds.find(isDefaultBuild) ?? builds[0];
        const method = INSTALL_METHODS[source];
        const group = groupOf(source);
        const deepLink = installDeepLink(pkg);
        const command = installCommand(pkg);
        // A source with no command sends people to a page: its own, or the app's.
        const page =
          method.kind === "link" && !deepLink ? httpUrl(pkg.homepage ?? appHomepage) : undefined;
        const website = installWebsiteLink(pkg);
        return {
          id: source,
          group,
          label: placeLabel(source),
          pkg,
          otherBuilds: builds.filter((build) => build !== pkg),
          crossDistro: CROSS_DISTRO_GROUP_IDS.has(group),
          command,
          deepLink,
          deepLinkNeedsFrame: Boolean(deepLink && method.deepLink?.needsIframeDetection),
          page,
          websiteLink: website && website.url !== page ? website : undefined,
          setup: method.setup,
          setupId: SETUP_IDS[source],
          attribution: method.attribution,
          sandboxed: group === "Flatpak",
          pros:
            PROS[source] ??
            `It comes from ${group} itself and updates with the rest of your system.`,
        };
      })
  );
}

/** Whether a way's one-time setup is still to do, as far as the settings and the selected system say. */
export function needsSetup(
  way: InstallWay,
  installGroups: readonly InstallFormatGroup[],
  os: OsCatalogEntry | undefined,
): boolean {
  if (!way.setup) return false;
  const option = installGroups
    .flatMap((group) => group.specialRepos)
    .find((repo) => repo.id === way.setupId);
  if (!option) return true;
  return !isRepoEffectivelyActivated(option, os ? new Set(os.preActivatedRepoIds) : undefined);
}

export interface WaysForSystem {
  /** The ways that fit the selected system and the visitor's settings; all of them without a system. */
  here: InstallWay[];
  /** The ways for other distributions, or for platforms the visitor hid. */
  elsewhere: InstallWay[];
  /** The one the page puts forward, among `here`. */
  best?: InstallWay;
}

/** The distributions whose software centers read apt repositories. */
const APT_SYSTEMS: ReadonlySet<string> = new Set([
  "Debian",
  "Ubuntu",
  "Linux Mint",
  "Pop!_OS",
  "Deepin",
  "MX Linux",
]);

/** Sources of a distribution's group that aren't the distribution's own packages: never put forward over those. */
const COMMUNITY: ReadonlySet<PackageSourceId> = new Set(["pacman-aur", "rpm-rpmfusion"]);

/**
 * Splits the ways by whether they fit the visitor's system, and picks the
 * one to put forward with the same rule as the listing cards
 * (`recommendedGroup`): the system's own packages, else Flatpak, else the
 * first platform the system uses.
 */
export function waysForSystem(
  ways: readonly InstallWay[],
  installGroups: readonly InstallFormatGroup[],
  os: OsCatalogEntry | undefined,
): WaysForSystem {
  const used = os ? recommendedGroupIds(os) : undefined;
  const fits = (way: InstallWay) => {
    // A publisher's own repository is an apt one: for the systems that use apt.
    if (way.id === "vendor-repos") return !os || APT_SYSTEMS.has(os.distroGroupId);
    const setting = installGroups.find((group) => group.id === way.group);
    return setting ? isGroupEffectivelyShown(setting, used) : true;
  };
  const here = ways.filter(fits);
  const group = recommendedGroup(
    [...new Set(here.map((way) => way.group))],
    preferredGroupIds(os),
    used,
    readyFormats(os),
  );
  const inGroup = here.filter((way) => way.group === group);
  return {
    here,
    elsewhere: ways.filter((way) => !fits(way)),
    best: inGroup.find((way) => !COMMUNITY.has(way.id)) ?? inGroup[0],
  };
}

/**
 * Why the way put forward is the one for the selected system ("Recommended
 * for Fedora", and a sentence when there is something true to say); nothing
 * without a system. `packages` is every package of the product: the
 * sentence mustn't say the system doesn't provide an app it has as another
 * edition or version.
 */
export function recommendationFor(
  here: readonly InstallWay[],
  os: OsCatalogEntry | undefined,
  packages: readonly SourcedPackage[],
): InstallRecommendation | undefined {
  const groups = [...new Set(here.map((way) => way.group))].map((group) => ({
    group,
    sources: here.filter((way) => way.group === group).map((way) => way.id),
  }));
  return recommendInstallOption(
    groups,
    os,
    packages.some((pkg) => nativeGroupIds(os).includes(groupOf(pkg.source))),
  );
}

/**
 * What the page's main button does for a way:
 * - `install`: starts the install in the software center;
 * - `page`: opens the page where it is downloaded or bought;
 * - `steps`: nothing can start from a click (there is only a command to
 *   paste), so the button opens the instructions.
 *
 * A one-time setup that may still be to do doesn't change the button: a
 * button that only opened another one read as a detour. The page says it
 * next to the button instead (see `needsSetup`).
 */
export type MainAction =
  | { kind: "install"; url: string; label: string; needsFrame: boolean }
  | { kind: "page"; url: string; label: string }
  | { kind: "steps"; label: string };

/** Sources whose page is a file to download rather than a shop or a list of installers. */
const DOWNLOADS: ReadonlySet<PackageSourceId> = new Set([
  "appimage",
  "appimage-manual",
  "appimagehub",
  "github-releases",
]);

export function mainAction(way: InstallWay): MainAction {
  if (way.deepLink) {
    return {
      kind: "install",
      url: way.deepLink,
      label: "Install",
      needsFrame: way.deepLinkNeedsFrame,
    };
  }
  if (way.page && !way.command) {
    return {
      kind: "page",
      url: way.page,
      label: DOWNLOADS.has(way.id)
        ? "Download"
        : way.id === "vendor-repos"
          ? "See the website"
          : `Open on ${way.label}`,
    };
  }
  return { kind: "steps", label: "How to install" };
}
