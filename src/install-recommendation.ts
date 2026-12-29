// Which install option a page recommends for the visitor's system, and the
// words that say why. Pure on purpose: the listing cards' platform stack,
// the install drawer and the page redesign share one rule, unit-tested in
// install-recommendation.spec.ts.

import type { PackageSourceId } from "~/catalog-types";
import {
  nativeGroupIds,
  preferredGroupIds,
  recommendedGroupIds,
  type OsCatalogEntry,
} from "~/os-catalog";

/** The cross-distribution format each ready-made setup belongs to (`OsCatalogEntry.preActivatedRepoIds`). */
const READY_FORMATS: Record<string, string> = {
  "snap-store": "Snap",
  flathub: "Flatpak",
  "elementary-appcenter": "Flatpak",
};

/**
 * The formats a system comes with, ready to use: Snap on Ubuntu, Flatpak on
 * Linux Mint. Each distribution's own choice, so the page follows it
 * before suggesting a format the visitor would have to set up.
 */
export function readyFormats(os: OsCatalogEntry | undefined): string[] {
  return [...new Set((os?.preActivatedRepoIds ?? []).flatMap((id) => READY_FORMATS[id] ?? []))];
}

/**
 * The way to install an app this page recommends, among the platform
 * groups it's on: the selected OS's own packages, or those of the
 * distribution it is built on (`osGroups`, in the order to look: a format
 * the OS favours comes first there; its package
 * manager, nothing to set up), else a format the OS comes with (`ready`: Snap on
 * Ubuntu), else Flatpak (works on every distribution), else the first
 * group the OS uses, else the first one listed. Snap comes last wherever
 * the OS doesn't ship it.
 */
export function recommendedGroup(
  present: string[],
  osGroups: readonly string[],
  usedByOs: Set<string> | undefined,
  ready: readonly string[] = [],
): string | undefined {
  const native = osGroups.find((group) => present.includes(group));
  if (native) return native;
  const shipped = ready.find((group) => present.includes(group));
  if (shipped) return shipped;
  if (present.includes("Flatpak")) return "Flatpak";
  // Snap is Canonical's own format: put forward on the systems that come
  // with it (above), and only as a last resort anywhere else.
  // Among what the OS can use at all (everything, when it isn't known).
  const usable = present.filter((group) => usedByOs?.has(group) ?? true);
  return usable.find((group) => group !== "Snap") ?? usable[0] ?? present[0];
}

/**
 * Sources that sit in a distribution's group without being the
 * distribution's own packages: the AUR is written by Arch users, RPM Fusion
 * is an extra software source for Fedora. A group that only has these
 * doesn't "come from the system itself".
 */
const COMMUNITY_SOURCES: ReadonlySet<PackageSourceId> = new Set([
  "pacman-aur",
  "rpm-rpmfusion",
  "slackbuilds",
]);

export interface InstallGroupSources {
  group: string;
  sources: readonly PackageSourceId[];
}

export interface InstallRecommendation {
  /** The recommended platform group, one of the groups passed in. */
  group: string;
  /** "Recommended for Ubuntu". */
  badge: string;
  /** One sentence saying why, when there is something true to say. */
  reason?: string;
}

/**
 * Whether the selected system's packages are its own (Ubuntu, Fedora,
 * openSUSE Tumbleweed, NixOS with Nixpkgs) or another distribution's that
 * it is based on (Zorin OS and elementary OS use Ubuntu's, Manjaro Arch's).
 */
function ownsGroup(os: OsCatalogEntry, group: string): boolean {
  return group === os.distroGroupId && (os.label.startsWith(group) || group === "Nixpkgs");
}

/**
 * The install option to put first, badge and open for the selected system,
 * among the groups the drawer shows. Nothing without a selected system:
 * the drawer then asks to choose one instead.
 *
 * `osGroupListedElsewhere`: the system does have this product, just not in
 * the groups shown (another edition or version, or a group the visitor
 * hid), so the Flatpak reason can't claim the system doesn't provide it.
 */
export function recommendInstallOption(
  groups: readonly InstallGroupSources[],
  os: OsCatalogEntry | undefined,
  osGroupListedElsewhere = false,
): InstallRecommendation | undefined {
  if (!os) return undefined;
  const group = recommendedGroup(
    groups.map((entry) => entry.group),
    preferredGroupIds(os),
    recommendedGroupIds(os),
    readyFormats(os),
  );
  if (!group) return undefined;
  const badge = `Recommended for ${os.label}`;

  if (group === os.favoursGroupId) {
    return {
      group,
      badge,
      reason:
        group === "Snap"
          ? `Snap comes with ${os.label}: it's what its own app store installs first.`
          : `${os.label} installs its apps as ${group}s.`,
    };
  }
  if (nativeGroupIds(os).includes(group)) {
    const sources = groups.find((entry) => entry.group === group)?.sources ?? [];
    if (sources.every((source) => COMMUNITY_SOURCES.has(source))) return { group, badge };
    if (sources.includes("guix")) {
      // Not "updates with your system": see PROS in install-ways.ts.
      return {
        group,
        badge,
        reason: "It comes from Guix itself. Run guix upgrade to update it.",
      };
    }
    return {
      group,
      badge,
      reason: ownsGroup(os, group)
        ? `It comes from ${os.label} itself and updates with the rest of your system.`
        : `It's made for ${group}, which ${os.label} is based on, and updates with the rest of your system.`,
    };
  }
  if (group === "Snap" && readyFormats(os).includes("Snap")) {
    return {
      group,
      badge,
      reason: osGroupListedElsewhere
        ? `Snap comes with ${os.label}, ready to use.`
        : `${os.label} doesn't provide this app itself. Snap comes with ${os.label}, ready to use.`,
    };
  }
  if (group === "Flatpak") {
    return {
      group,
      badge,
      reason: osGroupListedElsewhere
        ? "Flatpak works on every distribution."
        : `${os.label} doesn't provide this app itself. Flatpak works on every distribution.`,
    };
  }
  return { group, badge };
}
