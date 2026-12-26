// The line under an app's screenshots that says where they come from:
// "Screenshots from Flathub", "Screenshots from inkscape.org". It names the
// place and never "the publisher": a store listing isn't always the
// developer's own. Pure, unit-tested in screenshot-credit.spec.ts.

import { isDefaultBuild, SOURCE_LABELS } from "~/catalog-types";
import type { PackageSourceId, ScreenshotsOrigin, SourcedPackage } from "~/catalog-types";
import { installWebsiteLink } from "~/install-methods";
import { httpUrl } from "~/safe-url";

export interface ScreenshotCredit {
  /** What follows "Screenshots from": "Flathub", "inkscape.org", "github.com/Cimbali/pympress". */
  place: string;
  /** The page that shows them there, when there is one to open. */
  url?: string;
  /** An AI model found them on the project's page and nobody has looked yet. */
  automatic: boolean;
}

/** Places whose name reads better after "from" than their install label does. */
const PLACE_NAMES: Partial<Record<PackageSourceId, string>> = {
  "snap-snapcraft": "the Snap Store",
  // The source is that site's feed: "AppImage" alone is a format, not a place.
  appimage: "appimage.github.io",
};

/**
 * Sites that host many projects: the host alone ("github.com") would say
 * nothing, so the credit adds the project, the first two parts of the path
 * (`owner/name`; `projects/name` on sourceforge.net).
 */
const CODE_HOSTS = new Set([
  "github.com",
  "gitlab.com",
  "codeberg.org",
  "bitbucket.org",
  "invent.kde.org",
  "salsa.debian.org",
  "framagit.org",
  "git.sr.ht",
  "sourceforge.net",
]);

/** A page as the place it is: its host without `www.`, plus the project on a code host. */
function pagePlace(page: string): string {
  const { hostname, pathname } = new URL(page);
  const host = hostname.replace(/^www\./, "");
  if (!CODE_HOSTS.has(host) && !host.startsWith("gitlab.")) return host;
  const project = pathname.split("/").filter(Boolean).slice(0, 2);
  return project.length === 2 ? `${host}/${project.join("/")}` : host;
}

/**
 * A catalog source as a place. The distributions' AppStream feeds
 * (`deb-debian-appstream`) are named after the distribution. The link is
 * the app's own listing there, only where that listing shows the pictures:
 * the stores do, a distribution's package page doesn't.
 */
function sourcePlace(
  source: string,
  packages: readonly SourcedPackage[],
): Pick<ScreenshotCredit, "place" | "url"> | undefined {
  const base = source.replace(/-appstream$/, "");
  if (!Object.hasOwn(SOURCE_LABELS, base)) return undefined;
  const id = base as PackageSourceId;
  // "Flathub (Flatpak)" is an install label: the place is "Flathub".
  const place = PLACE_NAMES[id] ?? SOURCE_LABELS[id].replace(/ \(.*\)$/, "");
  if (base !== source) return { place };
  const listed = packages.filter((pkg) => pkg.source === id);
  const pkg = listed.find(isDefaultBuild) ?? listed[0];
  const url =
    pkg && (installWebsiteLink(pkg)?.url ?? (id === "appimagehub" ? pkg.homepage : undefined));
  return { place, url: httpUrl(url) };
}

/** The credit for an app's screenshots; `undefined` when the dataset doesn't say where they come from. */
export function screenshotCredit(
  origin: ScreenshotsOrigin | undefined,
  packages: readonly SourcedPackage[] = [],
): ScreenshotCredit | undefined {
  if (!origin) return undefined;
  if ("source" in origin) {
    const place = sourcePlace(origin.source, packages);
    return place ? { ...place, automatic: false } : undefined;
  }
  const url = httpUrl(origin.page);
  if (!url) return undefined;
  return { place: pagePlace(url), url, automatic: origin.automatic === true };
}
