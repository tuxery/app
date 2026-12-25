// "Good to know": the few facts worth reading before installing, each one
// only when the catalog knows it. A check for what speaks for the app, an
// "i" for what to be aware of. Pure, unit-tested in good-to-know.spec.ts.

import type { Activity } from "~/app-facts";
import type { LicenseKind } from "~/license";

export interface KnowItem {
  id: "publisher" | "license" | "activity" | "sandbox" | "purchases" | "ai";
  tone: "good" | "info";
  title: string;
  detail: string;
}

export function goodToKnow(app: {
  isGame: boolean;
  developer?: string;
  /** Flathub checked who publishes it. */
  verified: boolean;
  licenseKind: LicenseKind;
  /** The license's short name ("MPL-2.0"), when it has one. */
  licenseName?: string;
  activity?: Activity;
  /** "10 days ago". */
  latestRelease?: string;
  /** One of the ways to install it runs apart from the rest of the system. */
  hasSandboxedWay: boolean;
  inAppPurchases?: boolean;
  aiFeatures?: boolean;
}): KnowItem[] {
  const thing = app.isGame ? "game" : "app";
  const items: KnowItem[] = [];
  if (app.verified) {
    items.push({
      id: "publisher",
      tone: "good",
      title: app.developer ? `Made by ${app.developer}` : "Verified publisher",
      detail: `Flathub has checked who publishes this ${thing}.`,
    });
  }
  if (app.licenseKind === "free") {
    items.push({
      id: "license",
      tone: "good",
      title: "Free software",
      detail: `${app.licenseName ? `${app.licenseName}: anyone` : "Anyone"} can use, study and share it.`,
    });
  } else if (app.licenseKind === "proprietary") {
    items.push({
      id: "license",
      tone: "info",
      title: "Proprietary software",
      detail: "It may need a paid license or an account.",
    });
  }
  if (app.activity) {
    const latest = app.latestRelease ? `Latest release ${app.latestRelease}.` : "";
    items.push({
      id: "activity",
      tone: app.activity.level === "active" ? "good" : "info",
      title: app.activity.level === "inactive" ? "No recent release" : app.activity.label,
      detail: latest || `${app.activity.detail}.`,
    });
  }
  if (app.hasSandboxedWay) {
    items.push({
      id: "sandbox",
      tone: "good",
      title: "Can run in a sandbox",
      detail: "Installed as a Flatpak, it's kept apart from the rest of your system.",
    });
  }
  if (app.inAppPurchases) {
    items.push({
      id: "purchases",
      tone: "info",
      title: "In-app purchases",
      detail: `Some things are sold inside the ${thing}.`,
    });
  }
  if (app.aiFeatures) {
    items.push({
      id: "ai",
      tone: "info",
      title: "AI features",
      detail: `This ${thing} says it uses AI.`,
    });
  }
  return items;
}
