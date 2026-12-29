import { CROSS_DISTRO_GROUP_IDS } from "~/settings";

/**
 * One tile in the Settings page's OS Selector tab. `distroGroupId` is this
 * distro's own native package group (matches an `~/settings`
 * `InstallFormatGroup.id`, which itself matches a `~/catalog-types`
 * `SOURCE_GROUP_MEMBERS` key) — `recommendedGroupIds` below always adds
 * the six `CROSS_DISTRO_GROUP_IDS` on top, so entries only need to name
 * their own native group, not repeat the same six every time.
 * `preActivatedRepoIds` names which `SpecialRepoOption.id`s this distro
 * family ships already enabled, out of the box — everything else recommended
 * still needs its setup step.
 *
 * Deliberately one tile per distro *family*, not per release version —
 * "as exhaustive as possible, but as few options as possible: consolidate
 * versions where you can" was the ask. A version/derivative only earns its
 * own tile when it genuinely changes what's recommended here (openSUSE
 * Tumbleweed vs. Leap are different release models entirely; elementary
 * OS ships its own AppCenter remote out of the box, Ubuntu doesn't); a
 * newer LTS — or an Arch derivative that's just Arch's own repos + AUR
 * with different branding (EndeavourOS, CachyOS, Garuda, ...) — that
 * keeps doing what its base already does doesn't. Same reasoning applies
 * the other way: Ubuntu's own official flavors (Kubuntu, Xubuntu,
 * Lubuntu, ...) differ only by desktop environment, never by package
 * source defaults, so they were never candidates for their own tile in
 * the first place.
 *
 * What each distribution ships and favours was checked against its own
 * documentation on 2026-12-28 (release notes, help pages, package
 * metadata). What could not be confirmed there stays on the cautious side:
 * a format is only "ready" when the distribution says so itself.
 */
export interface OsCatalogEntry {
  id: string;
  label: string;
  distroGroupId: string;
  /**
   * The distribution this one is built on, when it installs that one's
   * packages as they are: Linux Mint and Pop!_OS take most of their
   * software straight from Ubuntu's repositories, MX Linux from Debian's.
   * Their own group (`distroGroupId`) only holds what they write
   * themselves (a few dozen apps), so without this a Mint user would be
   * told Ubuntu's `apt` packages are for another system.
   */
  baseGroupId?: string;
  /**
   * A cross-distro format the distribution itself names as its way to
   * install apps, ahead of its package manager: elementary OS's AppCenter
   * only installs Flatpaks, Ubuntu's store puts Snap first.
   */
  favoursGroupId?: string;
  /** Formats the distribution blocks out of the box: Snap on Linux Mint. Never put forward there. */
  blockedGroupIds?: string[];
  preActivatedRepoIds: string[];
}

export const OS_CATALOG: OsCatalogEntry[] = [
  {
    id: "ubuntu",
    label: "Ubuntu",
    distroGroupId: "Ubuntu",
    // Ubuntu's own store puts Snap first, and Ubuntu is moving further
    // that way: Snap before its deb packages. The official flavors
    // (Kubuntu, Xubuntu...) follow the same policy: "Ubuntu and its
    // flavors consider debs and snaps the default experience", and none
    // installs Flatpak by default since 23.04. Ubuntu only: the systems
    // built on it (Mint, Pop!_OS, Zorin OS, elementary OS) each choose
    // otherwise.
    favoursGroupId: "Snap",
    preActivatedRepoIds: ["snap-store"],
  },
  { id: "debian", label: "Debian", distroGroupId: "Debian", preActivatedRepoIds: [] },
  {
    id: "linux-mint",
    label: "Linux Mint",
    distroGroupId: "Linux Mint",
    baseGroupId: "Ubuntu",
    // Ships Flatpak with Flathub added. Snap is blocked on purpose since
    // Mint 20 (`/etc/apt/preferences.d/nosnap.pref`, see Mint's user
    // guide): apt refuses to install snapd until that file is removed.
    blockedGroupIds: ["Snap"],
    preActivatedRepoIds: ["flathub"],
  },
  {
    id: "pop-os",
    label: "Pop!_OS",
    distroGroupId: "Pop!_OS",
    baseGroupId: "Ubuntu",
    preActivatedRepoIds: ["flathub"],
  },
  {
    id: "elementary",
    label: "elementary OS",
    // No dedicated catalog source group — elementary is Ubuntu-based, .deb
    // compatible, so its native packages come from the same "Ubuntu"
    // group everything else Ubuntu-based uses.
    distroGroupId: "Ubuntu",
    // AppCenter is Flatpak only, and elementary names Flatpak "the way to
    // install apps on elementary OS". Its own remote comes with the
    // system, and so does Flathub since OS 8.
    favoursGroupId: "Flatpak",
    preActivatedRepoIds: ["elementary-appcenter", "flathub"],
  },
  {
    id: "zorin",
    label: "Zorin OS",
    distroGroupId: "Ubuntu",
    // Zorin's help: its Software store installs "from the Zorin OS & Ubuntu
    // APT repositories, Flathub, and the Snap Store out of the box".
    preActivatedRepoIds: ["flathub", "snap-store"],
  },
  { id: "deepin", label: "Deepin", distroGroupId: "Deepin", preActivatedRepoIds: [] },
  {
    id: "mx-linux",
    label: "MX Linux",
    distroGroupId: "MX Linux",
    baseGroupId: "Debian",
    preActivatedRepoIds: [],
  },
  { id: "fedora", label: "Fedora", distroGroupId: "Fedora", preActivatedRepoIds: [] },
  { id: "arch", label: "Arch Linux", distroGroupId: "Arch Linux", preActivatedRepoIds: [] },
  {
    id: "manjaro",
    label: "Manjaro",
    // Same reasoning as elementary: no dedicated source, Arch-compatible
    // (pacman + its own repos), so it shares Arch Linux's native group.
    // Deliberately NOT folded into the plain "Arch Linux" tile itself,
    // unlike EndeavourOS/CachyOS/Garuda — Manjaro's AUR usage carries a
    // real, distro-specific risk the others don't: its own repos trail
    // Arch's by design (delayed-update model), so AUR packages built
    // against current Arch libraries can mismatch Manjaro's older ones.
    // Nothing in today's data model expresses "recommended, but riskier
    // here" — still just shows AUR the same as any other Arch-family
    // tile, this comment is the only place that nuance lives for now.
    distroGroupId: "Arch Linux",
    preActivatedRepoIds: [],
  },
  {
    id: "opensuse-tumbleweed",
    label: "openSUSE Tumbleweed",
    distroGroupId: "openSUSE",
    preActivatedRepoIds: [],
  },
  {
    id: "opensuse-leap",
    label: "openSUSE Leap",
    distroGroupId: "openSUSE",
    preActivatedRepoIds: [],
  },
  { id: "alpine", label: "Alpine Linux", distroGroupId: "Alpine Linux", preActivatedRepoIds: [] },
  { id: "void", label: "Void Linux", distroGroupId: "Void Linux", preActivatedRepoIds: [] },
  { id: "slackware", label: "Slackware", distroGroupId: "Slackware", preActivatedRepoIds: [] },
  { id: "solus", label: "Solus", distroGroupId: "Solus", preActivatedRepoIds: [] },
  { id: "gentoo", label: "Gentoo", distroGroupId: "Gentoo", preActivatedRepoIds: [] },
  { id: "nixos", label: "NixOS", distroGroupId: "Nixpkgs", preActivatedRepoIds: [] },
  { id: "guix-system", label: "Guix System", distroGroupId: "Guix", preActivatedRepoIds: [] },
];

export function findOsEntry(id: string | undefined): OsCatalogEntry | undefined {
  return id ? OS_CATALOG.find((entry) => entry.id === id) : undefined;
}

/** The groups whose packages are this system's own: its group, then the one it is built on. */
export function nativeGroupIds(entry: OsCatalogEntry | undefined): string[] {
  if (!entry) return [];
  return entry.baseGroupId ? [entry.distroGroupId, entry.baseGroupId] : [entry.distroGroupId];
}

/**
 * The groups to look in first, in order: the format the distribution
 * favours over its own packages when it names one, then its native groups.
 */
export function preferredGroupIds(entry: OsCatalogEntry | undefined): string[] {
  if (!entry) return [];
  return [...(entry.favoursGroupId ? [entry.favoursGroupId] : []), ...nativeGroupIds(entry)];
}

/** This entry's native groups plus every cross-distro format/storefront it doesn't block — see this file's header comment and `~/settings`'s `CROSS_DISTRO_GROUP_IDS`. */
export function recommendedGroupIds(entry: OsCatalogEntry): Set<string> {
  const blocked = new Set(entry.blockedGroupIds);
  return new Set(
    [...nativeGroupIds(entry), ...CROSS_DISTRO_GROUP_IDS].filter((group) => !blocked.has(group)),
  );
}

/**
 * The OS tiles grouped by lineage, for the settings page — 19 tiles in one
 * undivided grid were hard to scan. Every `OS_CATALOG` id belongs to
 * exactly one family (pinned by os-catalog.spec.ts); order is display
 * order.
 */
export const OS_FAMILIES: { title: string; osIds: string[] }[] = [
  {
    title: "Ubuntu and Debian based",
    osIds: [
      "ubuntu",
      "debian",
      "linux-mint",
      "pop-os",
      "elementary",
      "zorin",
      "deepin",
      "mx-linux",
    ],
  },
  { title: "Fedora and openSUSE", osIds: ["fedora", "opensuse-tumbleweed", "opensuse-leap"] },
  { title: "Arch based", osIds: ["arch", "manjaro"] },
  {
    title: "Others",
    osIds: ["alpine", "void", "slackware", "solus", "gentoo", "nixos", "guix-system"],
  },
];
