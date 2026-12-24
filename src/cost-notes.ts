// What a visitor should know about paying or signing up before they leave
// Tuxery for a store or a publisher's site. The catalog has no price: these
// notes come from the three facts it does have (the source, the license
// kind, in-app purchases), so they say "may" where the data can't be sure.
// Pure, unit-tested in cost-notes.spec.ts.

import type { PackageSourceId } from "~/catalog-types";
import type { LicenseKind } from "~/license";
import { httpUrl } from "~/safe-url";

/**
 * A note for one install option, by where it sends the visitor. GOG only:
 * it is the one source that is a shop. Lutris isn't one (its installers are
 * mostly free games, and a paid one is bought elsewhere), so it gets none.
 */
export function sourceCostNote(source: PackageSourceId): string | undefined {
  return source === "gog"
    ? "GOG sells its games. You need a GOG account, and most games are paid."
    : undefined;
}

export interface CostNote {
  id: "proprietary" | "in-app-purchases";
  text: string;
  /** Words of `text` to turn into a link, when the app has a website. */
  link?: { phrase: string; url: string };
}

const PUBLISHER_WEBSITE = "the publisher's website";

/** Notes about the app itself, whatever the install option. */
export function appCostNotes(app: {
  licenseKind: LicenseKind;
  homepage?: string;
  inAppPurchases?: boolean;
}): CostNote[] {
  const notes: CostNote[] = [];
  if (app.licenseKind === "proprietary") {
    const url = httpUrl(app.homepage);
    notes.push({
      id: "proprietary",
      text: `This is proprietary software. It may need a paid license or an account: check ${PUBLISHER_WEBSITE} first.`,
      link: url ? { phrase: PUBLISHER_WEBSITE, url } : undefined,
    });
  }
  if (app.inAppPurchases) {
    notes.push({ id: "in-app-purchases", text: "Offers in-app purchases." });
  }
  return notes;
}
