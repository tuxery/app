import type { PackageSourceId } from "~/catalog-types";

export interface StorePageInfo {
  id: PackageSourceId;
  name: string;
  tagline: string;
  /** A few words for the homepage's Stores list. */
  summary: string;
  method: string;
  externalUrl: string;
  /** What "Recently updated" is sorted by for this store, when it gives a date at all (AppImageHub, GOG and Lutris don't, so their pages have no such row). */
  recentNote?: string;
}

// Only the sources with a real, browsable storefront of their own get a
// dedicated page (`/sources/<id>/`) — not every `/docs/sources/` credit (a distro's raw
// package index isn't a "store" anyone visits directly the way Flathub,
// the Snap Store, AppImageHub, GOG, or Lutris are). Three universal app
// stores, one per format (Flatpak, Snap, AppImage), and two gaming
// storefronts, replacing the homepage's old "All games"/"Lutris
// only"/"All apps" tiles (those still exist — see /apps/, /games/,
// /browse/ — this is a different, source-scoped surface).
export const STORE_PAGES: StorePageInfo[] = [
  {
    id: "flatpak-flathub",
    summary: "Flatpak apps, sandboxed",
    name: "Flathub",
    tagline: "The Flatpak store. Its apps work the same on every distribution.",
    method: "Tuxery reads the list of apps that Flathub publishes.",
    externalUrl: "https://flathub.org",
    recentNote: "Newest release first, by the date each app's developers give.",
  },
  {
    id: "snap-snapcraft",
    summary: "Canonical's app store",
    name: "Snap Store",
    tagline: "Canonical's app store. It comes already installed on Ubuntu.",
    method: "Tuxery reads the Snap Store's search, page by page.",
    externalUrl: "https://snapcraft.io/store",
    recentNote: "Newest upload first, by the date each version reached the Snap Store.",
  },
  {
    id: "appimagehub",
    summary: "Apps in a single file",
    name: "AppImageHub",
    tagline:
      "The AppImage catalog. Each app is a single file that you download and run, on any distribution.",
    method: "Tuxery reads AppImageHub's catalog once a week, with opendesktop.org's permission.",
    externalUrl: "https://www.appimagehub.com",
  },
  {
    id: "gog",
    summary: "DRM-free games",
    name: "GOG",
    tagline: "Games picked and sold by GOG.com, without copy protection (DRM-free).",
    method: "Tuxery lists the games from GOG's catalog that run on Linux.",
    externalUrl: "https://www.gog.com",
  },
  {
    id: "lutris",
    summary: "Game installers",
    name: "Lutris",
    tagline: "An open-source game launcher with ready-made installers for games made for Linux.",
    method: "Tuxery reads Lutris's installers and keeps the ones for games made for Linux.",
    externalUrl: "https://lutris.net",
  },
];

export function hasStorePage(source: PackageSourceId): boolean {
  return STORE_PAGES.some((store) => store.id === source);
}
