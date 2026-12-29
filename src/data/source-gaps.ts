import type { PackageSourceId } from "~/catalog-types";

// What Tuxery gets from each source, field by field, and why a field is
// missing when it is — kept by hand, like /docs/sources/'s METHODS, from
// tuxery/catalog: which fields each connector sets (`src/sources/*/
// normalize.ts`, a distro's AppStream connector counted with the distro),
// config/source-terms.json (permissions and answers) and docs/sources.md.
// Rendered by /docs/source-gaps/; the "todo" cells are what
// /docs/contribute/ points contributors to.

/** One cell of the table. Anything not listed for a source is `"none"`. */
export type Availability =
  | "yes"
  | "none"
  | "refused"
  | "waiting"
  | "todo"
  | "kept-private"
  | "not-applicable";

export const AVAILABILITY: Record<Availability, { label: string; description: string }> = {
  yes: { label: "Available", description: "Tuxery gets it from this source." },
  none: {
    label: "Not available",
    description: "The source doesn't publish it, or not in a form Tuxery reads.",
  },
  refused: {
    label: "Refused",
    description: "The source publishes it, but asked us not to collect it.",
  },
  waiting: {
    label: "Waiting",
    description: "The source is working on it, or we've asked and are waiting for an answer.",
  },
  todo: {
    label: "Not built yet",
    description: "Available and allowed, but nobody has built it yet. Help is welcome.",
  },
  "kept-private": {
    label: "Kept private",
    description:
      "Shown on Tuxery, but left out of the open-data downloads, at the source's request or as our own precaution.",
  },
  "not-applicable": {
    label: "n/a",
    description: "Doesn't apply to this source.",
  },
};

/** Each column: a short header, and what it means (the header's tooltip and the legend). */
export const FIELDS = {
  icon: { short: "Icon", long: "App icon" },
  screenshots: { short: "Shots", long: "Screenshots" },
  description: { short: "About", long: "Long description" },
  rating: { short: "Ratings", long: "User ratings" },
  popularity: { short: "Popular", long: "Popularity or install figures" },
  releaseDate: { short: "Dates", long: "Release or upload dates" },
  size: { short: "Size", long: "Download or installed size" },
  openData: { short: "Open data", long: "In the open-data downloads" },
} as const;

export type Field = keyof typeof FIELDS;

/** Where we stand with the source's maintainers about using their data. */
export type Permission = "agreed" | "limited" | "asked" | "public-index" | "not-needed";

export const PERMISSIONS: Record<Permission, string> = {
  agreed: "Agreed",
  limited: "Agreed, with limits",
  asked: "Asked, no answer yet",
  "public-index": "Public index",
  "not-needed": "Covered by its license",
};

/** The same in a word or two, for the table's narrow last column (the full label is its tooltip). */
export const PERMISSIONS_SHORT: Record<Permission, string> = {
  agreed: "Agreed",
  limited: "With limits",
  asked: "No answer yet",
  "public-index": "Public index",
  "not-needed": "By license",
};

export interface SourceNote {
  /** The field or topic the note explains. */
  what: string;
  availability: Availability;
  /** One or two sentences, in plain words. */
  note: string;
}

export interface SourceRow {
  id: PackageSourceId;
  permission: Permission;
  /** The permission's specifics, when there are any: who answered, when, on what terms. */
  permissionNote?: string;
  /** Fields this source fills or explains; every other field is `"none"`. */
  fields: Partial<Record<Field, Availability>>;
  notes?: SourceNote[];
}

/** AppStream metadata, as the distros publish it alongside their package index. */
const APPSTREAM = { icon: "yes", screenshots: "yes", description: "yes" } as const;

const API_REFUSED =
  "Only published through Flathub's API, which Flathub asked us not to read (2026-11-10).";

export const SOURCE_ROWS: SourceRow[] = [
  {
    id: "flatpak-flathub",
    permission: "limited",
    permissionNote:
      "Flathub answered our question (2026-11-10): read the AppStream file it publishes for software centers, not its API.",
    fields: {
      ...APPSTREAM,
      rating: "yes",
      popularity: "refused",
      releaseDate: "yes",
      size: "refused",
      openData: "kept-private",
    },
    notes: [
      {
        what: "Install counts and Popular list",
        availability: "refused",
        note: `${API_REFUSED} This is why Tuxery has no download counts.`,
      },
      {
        what: "Download size and sandbox permissions",
        availability: "refused",
        note: API_REFUSED,
      },
      {
        what: "Ratings",
        availability: "yes",
        note: "From GNOME's ODRS, not from Flathub. Its maintainer agreed to our use.",
      },
      {
        what: "Open data",
        availability: "kept-private",
        note: "Flathub didn't say whether a public copy of its AppStream data is fine, and its site terms forbid copying any part of its service.",
      },
    ],
  },
  {
    id: "flatpak-appcenter",
    permission: "public-index",
    permissionNote:
      "We wrote in a public discussion (2026-11-10) and have no answer on record. We don't press for one: maintainers get enough mail.",
    fields: { ...APPSTREAM, rating: "yes", releaseDate: "yes" },
  },
  {
    id: "snap-snapcraft",
    permission: "asked",
    permissionNote:
      "The store's robots.txt disallows automated reading and its API is undocumented, so we asked Canonical (2026-11-15). Until it answers we keep requests low and our copy private.",
    fields: { ...APPSTREAM, releaseDate: "yes", openData: "kept-private" },
    notes: [
      {
        what: "Ratings and install counts",
        availability: "none",
        note: "The Snap Store shows neither publicly, so Snap-only apps can't appear in trending lists.",
      },
      {
        what: "Release date",
        availability: "yes",
        note: "The date each release was published to the store.",
      },
    ],
  },
  {
    id: "appimage",
    permission: "not-needed",
    permissionNote: "The catalog is under the MIT license, and offers its feed for reuse.",
    fields: { icon: "yes", screenshots: "yes" },
  },
  {
    id: "appimage-manual",
    permission: "not-needed",
    permissionNote:
      "Our own hand-kept list of apps with no other source, linking to each project's own download.",
    fields: { icon: "yes", screenshots: "yes" },
  },
  {
    id: "appimagehub",
    // Its conditions (private copy, a link to its page) cost visitors nothing.
    permission: "agreed",
    permissionNote:
      "opendesktop.org allowed a weekly read on 2026-10-20, extended on 2026-11-10 to descriptions and preview images, on conditions (see Open data).",
    fields: { icon: "waiting", screenshots: "yes", description: "yes", openData: "kept-private" },
    notes: [
      {
        what: "Icon and license",
        availability: "waiting",
        note: "Their API doesn't provide them yet, and opendesktop.org is working on it. Until then we show the first preview image, which is usually the icon.",
      },
      {
        what: "Open data",
        availability: "kept-private",
        note: "opendesktop.org's condition: the texts are written by its uploaders and may not be redistributed.",
      },
    ],
  },
  {
    id: "deb-debian",
    permission: "agreed",
    permissionNote:
      "A Debian Developer answered on debian-legal (2026-11-10): no one would mind, and it would likely be fair use anyway. A personal view, not an official Debian position.",
    fields: { ...APPSTREAM, popularity: "yes", size: "yes" },
  },
  {
    id: "deb-ubuntu",
    permission: "public-index",
    permissionNote:
      "We wrote to Canonical (2026-11-15) and have no answer on record. We don't press for one: maintainers get enough mail.",
    fields: { ...APPSTREAM, size: "yes" },
  },
  {
    id: "deb-mint",
    permission: "public-index",
    permissionNote:
      "We wrote to Linux Mint (2026-11-09) and have no answer on record. We don't press for one: maintainers get enough mail.",
    fields: {},
  },
  {
    id: "deb-popos",
    permission: "public-index",
    permissionNote:
      "We wrote in a public issue (2026-11-09) and have no answer on record. We don't press for one: maintainers get enough mail.",
    fields: {},
  },
  {
    id: "deb-deepin",
    permission: "public-index",
    permissionNote:
      "We wrote to Deepin (2026-11-09) and have no answer on record. We don't press for one: maintainers get enough mail.",
    fields: {},
  },
  {
    id: "deb-mxlinux",
    permission: "agreed",
    permissionNote:
      "MX Linux answered on its forum (2026-11-13): the data is public, fine as long as we don't modify it or strain its servers.",
    fields: {},
  },
  {
    id: "rpm-fedora",
    permission: "not-needed",
    permissionNote:
      "Fedora's package recipes, where the summaries come from, are under the MIT license by default.",
    fields: { ...APPSTREAM, releaseDate: "yes", size: "yes" },
  },
  {
    id: "rpm-opensuse",
    permission: "agreed",
    permissionNote: "The openSUSE Board gave written permission (2026-11-27).",
    fields: { ...APPSTREAM, releaseDate: "yes", size: "yes" },
  },
  {
    id: "rpm-rpmfusion",
    permission: "public-index",
    permissionNote:
      "We wrote to its developers' list (2026-11-10) and have no answer on record. We don't press for one: maintainers get enough mail.",
    fields: { size: "yes" },
  },
  {
    id: "pacman-arch",
    permission: "not-needed",
    permissionNote:
      "Arch's package recipes are under 0BSD, which asks for nothing in return. Its popularity figures come from pkgstats, under CC BY-SA 4.0 (see How rankings work).",
    fields: { ...APPSTREAM, popularity: "yes", releaseDate: "yes", size: "yes" },
  },
  {
    id: "pacman-aur",
    permission: "not-needed",
    permissionNote:
      "Under Arch's terms, a recipe that names no license is under the GPL-3; newer ones are often 0BSD. We read the one file the AUR publishes for this.",
    fields: { popularity: "yes" },
  },
  {
    id: "nix-nixpkgs",
    permission: "not-needed",
    permissionNote: "Nixpkgs is under the MIT license, package descriptions included.",
    fields: { description: "yes" },
  },
  {
    id: "apk-alpine",
    permission: "public-index",
    permissionNote:
      "We wrote to its development list (2026-11-10) and have no answer on record. We don't press for one: maintainers get enough mail.",
    fields: { size: "yes" },
  },
  {
    id: "xbps-void",
    permission: "not-needed",
    permissionNote: "Void's packages repository is under a BSD license.",
    fields: { size: "yes" },
  },
  {
    id: "slackware",
    permission: "agreed",
    permissionNote: "Slackware's maintainer answered (2026-11-11): no problem.",
    fields: {},
  },
  {
    id: "slackbuilds",
    permission: "public-index",
    permissionNote:
      "Its build scripts must carry an open license, but nothing is said about the details that come with them. We keep only facts and the one-line description, and leave out maintainers' names.",
    fields: {},
  },
  {
    id: "guix",
    permission: "not-needed",
    permissionNote:
      "Guix's package definitions are under the GPL-3.0 or later, descriptions included.",
    fields: {},
  },
  {
    id: "eopkg-solus",
    permission: "agreed",
    permissionNote:
      "Solus's maintainers answered (2026-11-10): once a week is fine, and we now read its stable repository (Polaris), as they advised.",
    fields: { size: "yes" },
    notes: [
      {
        what: "License of the data",
        availability: "yes",
        note: "Open licenses, file by file: GPL-2 for older recipes, MPL-2.0 for new contributions.",
      },
    ],
  },
  {
    id: "ebuild-gentoo",
    permission: "agreed",
    permissionNote: "Gentoo answered that our use is fine, under the GPL-2 (2026-11-10).",
    fields: {},
  },
  {
    id: "gog",
    permission: "asked",
    fields: {
      icon: "refused",
      screenshots: "refused",
      description: "refused",
      rating: "refused",
      popularity: "refused",
      openData: "kept-private",
    },
    permissionNote:
      "GOG's User Agreement (§11.1(e)) forbids extraction tools that collect information about GOG services. We've stopped reading GOG, took its data off Tuxery and asked for permission (2026-11-10). Without an answer by 2027-01-15, we remove GOG as a source.",
    notes: [
      {
        what: "Updates",
        availability: "refused",
        note: "Stopped: a game other sources also carry stays listed, without its GOG option.",
      },
      {
        what: "Open data",
        availability: "kept-private",
        note: "GOG's terms reserve its catalog data and texts.",
      },
    ],
  },
  {
    id: "lutris",
    permission: "agreed",
    permissionNote:
      "Lutris's founder answered (2026-11-10): reading its API is fine. Its genres come partly from IGDB, one of the places it imports from.",
    fields: { icon: "yes", description: "yes" },
  },
  {
    id: "github-releases",
    permission: "not-needed",
    permissionNote:
      "GitHub's terms cover reading its API and public repositories, so we haven't asked.",
    fields: { popularity: "yes", releaseDate: "yes" },
  },
  {
    id: "vendor-repos",
    permission: "public-index",
    permissionNote:
      "The repositories software publishers offer for installing their apps. We keep one line of text per app and link to the publisher.",
    fields: {},
  },
  {
    id: "brew-homebrew",
    permission: "not-needed",
    permissionNote:
      "Homebrew documents its JSON files as a public API, and its formulae and casks are BSD-2-Clause, so we haven't asked. Their license notices ship with our copy.",
    fields: { popularity: "yes" },
    notes: [
      {
        what: "Popularity",
        availability: "yes",
        note: "Homebrew's 30-day install counts. Most of those installs are on macOS. Casks have no counts.",
      },
      {
        what: "Icon and screenshots",
        availability: "none",
        note: "Homebrew publishes none.",
      },
    ],
  },
];

/** A cell's value: open data is available unless said otherwise, everything else isn't. */
export function cellOf(row: SourceRow, field: Field): Availability {
  return row.fields[field] ?? (field === "openData" ? "yes" : "none");
}

/** Every note marked "todo", with its source id — for /docs/contribute/ and the page's own summary. */
export function todoNotes(): { id: PackageSourceId; note: SourceNote }[] {
  return SOURCE_ROWS.flatMap((row) =>
    (row.notes ?? [])
      .filter((note) => note.availability === "todo")
      .map((note) => ({ id: row.id, note })),
  );
}
