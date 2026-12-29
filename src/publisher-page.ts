// Publisher pages: what a software's publisher (or Tuxery, on a page nobody
// claimed) wrote about it. In the dataset a page is one more package of the
// product, from catalog's `tuxery` source (tuxery/catalog,
// docs/publisher-pages.md): its fields already won over the other sources'
// when the product was built, so all the site has left to do is say whose
// page it is, and offer the publisher's site when nothing can be installed.
// Pure, so it is unit-tested.

import { isInstallSource, type CatalogApp, type SourcedPackage } from "./catalog-types";

/** catalog's source id for publisher pages. Not an install source: it has no `SOURCE_LABELS` entry. */
export const PUBLISHER_PAGE_SOURCE = "tuxery";

type PageApp = Pick<CatalogApp, "name" | "developer" | "packages">;

function pagesOf(packages: readonly SourcedPackage[]): SourcedPackage[] {
  return packages.filter((pkg) => (pkg.source as string) === PUBLISHER_PAGE_SOURCE && pkg.page);
}

/**
 * Who keeps the page, when its publisher wrote it: the "Official page"
 * mark. `undefined` for every other page, a correction by Tuxery included:
 * that one is ours, not the publisher's word.
 */
export function officialPage(app: PageApp): { keptBy: string } | undefined {
  const official = pagesOf(app.packages).some((pkg) => pkg.page?.writtenBy === "publisher");
  return official ? { keptBy: app.developer ?? app.name } : undefined;
}

/**
 * Whether the product has a page and nothing to install: no store or
 * distribution lists it, so the page sends people to the publisher's own
 * site in place of an Install button.
 */
export function opensOnWebsite(app: PageApp): boolean {
  return (
    pagesOf(app.packages).length > 0 && !app.packages.some((pkg) => isInstallSource(pkg.source))
  );
}
