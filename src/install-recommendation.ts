// Which install option a page recommends for the visitor's system, and the
// words that say why. Pure on purpose: the listing cards' platform stack,
// the install drawer and the page redesign share one rule, unit-tested in
// install-recommendation.spec.ts.

import type { PackageSourceId } from "~/catalog-types";
import { recommendedGroupIds, type OsCatalogEntry } from "~/os-catalog";

/**
 * The way to install an app this page recommends, among the platform
 * groups it's on: the selected OS's own packages (its package manager,
 * nothing to set up), else Flatpak (works on every distribution), else
 * the first group the OS uses, else the first one listed.
 */
export function recommendedGroup(
  present: string[],
  osGroup: string | undefined,
  usedByOs: Set<string> | undefined,
): string | undefined {
  if (osGroup && present.includes(osGroup)) return osGroup;
  if (present.includes("Flatpak")) return "Flatpak";
  return present.find((group) => usedByOs?.has(group)) ?? present[0];
}

/**
 * Sources that sit in a distribution's group without being the
 * distribution's own packages: the AUR is written by Arch users, RPM Fusion
 * is an extra software source for Fedora. A group that only has these
 * doesn't "come from the system itself".
 */
const COMMUNITY_SOURCES: ReadonlySet<PackageSourceId> = new Set(["pacman-aur", "rpm-rpmfusion"]);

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
function ownsItsGroup(os: OsCatalogEntry): boolean {
  return os.label.startsWith(os.distroGroupId) || os.distroGroupId === "Nixpkgs";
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
    os.distroGroupId,
    recommendedGroupIds(os),
  );
  if (!group) return undefined;
  const badge = `Recommended for ${os.label}`;

  if (group === os.distroGroupId) {
    const sources = groups.find((entry) => entry.group === group)?.sources ?? [];
    if (sources.every((source) => COMMUNITY_SOURCES.has(source))) return { group, badge };
    return {
      group,
      badge,
      reason: ownsItsGroup(os)
        ? `It comes from ${os.label} itself and updates with the rest of your system.`
        : `It's made for ${group}, which ${os.label} is based on, and updates with the rest of your system.`,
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
