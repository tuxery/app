import { describe, expect, it } from "vitest";
import { goodToKnow } from "./good-to-know";

const base = {
  isGame: false,
  verified: false,
  licenseKind: "unknown",
  hasSandboxedWay: false,
} as const;

describe("goodToKnow", () => {
  it("says nothing when the catalog knows nothing", () => {
    expect(goodToKnow(base)).toEqual([]);
  });

  it("lists what speaks for a well-known app", () => {
    const items = goodToKnow({
      ...base,
      developer: "Mozilla",
      verified: true,
      licenseKind: "free",
      licenseName: "MPL-2.0",
      activity: {
        level: "active",
        label: "Actively maintained",
        detail: "8 releases in the last year",
      },
      latestRelease: "10 days ago",
      hasSandboxedWay: true,
    });
    expect(items.map((item) => [item.tone, item.title, item.detail])).toEqual([
      ["good", "Made by Mozilla", "Flathub has checked who publishes this app."],
      ["good", "Free software", "MPL-2.0: anyone can use, study and share it."],
      ["good", "Actively maintained", "Latest release 10 days ago."],
      [
        "good",
        "Can run in a sandbox",
        "Installed as a Flatpak, it's kept apart from the rest of your system.",
      ],
    ]);
  });

  it("flags what to be aware of without calling it bad", () => {
    const items = goodToKnow({
      ...base,
      isGame: true,
      licenseKind: "proprietary",
      activity: { level: "inactive", label: "Inactive", detail: "Latest release 3 years ago" },
      inAppPurchases: true,
      aiFeatures: true,
    });
    expect(items.map((item) => [item.tone, item.title])).toEqual([
      ["info", "Proprietary software"],
      ["info", "No recent release"],
      ["info", "In-app purchases"],
      ["info", "AI features"],
    ]);
    expect(items[1].detail).toBe("Latest release 3 years ago.");
    expect(items[2].detail).toBe("Some things are sold inside the game.");
  });

  it("names a verified publisher even without a developer name", () => {
    expect(goodToKnow({ ...base, verified: true })[0].title).toBe("Verified publisher");
  });
});
