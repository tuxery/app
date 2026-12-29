// The upstream project's own links the catalog carries beyond its homepage
// (AppStream's `<url type="...">`), as labelled actions for the product
// page — in an order that reads as "get involved": report, code, help,
// give. Pure, unit-tested in project-links.spec.ts.

import { httpUrl } from "~/safe-url";

/** Mirrors `tuxery/catalog`'s `PROJECT_LINK_TYPES`. */
export type ProjectLinkType =
  | "bugtracker"
  | "vcs-browser"
  | "donation"
  | "translate"
  | "contribute"
  | "help"
  | "faq"
  | "contact";

export type ProjectLinks = Partial<Record<ProjectLinkType, string>> & {
  /** The game's Steam page, by Wikidata (catalog's `StoreLinkType`): a place to buy it, not a link of the project. */
  steam?: string;
};

const STEAM_PAGE = /^https:\/\/store\.steampowered\.com\/app\/\d+\/?$/;

/** The game's Steam page, when the catalog has one and it is one. */
export function steamPage(links: ProjectLinks | undefined): string | undefined {
  const url = links?.steam;
  return url && STEAM_PAGE.test(url) ? url : undefined;
}

const LABELS: [ProjectLinkType, string][] = [
  ["bugtracker", "Report a bug to the developers"],
  ["vcs-browser", "See the source code"],
  ["contribute", "Contribute to the project"],
  ["translate", "Help translate"],
  ["donation", "Donate"],
  ["help", "User guide"],
  ["faq", "Common questions"],
  ["contact", "Contact the developers"],
];

export function projectLinks(
  links: ProjectLinks | undefined,
): { type: ProjectLinkType; label: string; href: string }[] {
  if (!links) return [];
  return LABELS.flatMap(([type, label]) => {
    // Only http(s) links: AppStream also allows mailto: and others, which
    // shouldn't open as a page.
    const href = httpUrl(links[type]);
    return href ? [{ type, label, href }] : [];
  });
}
