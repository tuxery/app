import { describe, expect, it } from "vitest";
import { appCostNotes, sourceCostNote } from "./cost-notes";

describe("sourceCostNote", () => {
  it("warns about GOG, the one source that sells what it lists", () => {
    expect(sourceCostNote("gog")).toBe(
      "GOG sells its games. You need a GOG account, and most games are paid.",
    );
  });

  it("says nothing for the other sources", () => {
    expect(sourceCostNote("lutris")).toBeUndefined();
    expect(sourceCostNote("flatpak-flathub")).toBeUndefined();
    expect(sourceCostNote("deb-ubuntu")).toBeUndefined();
  });
});

describe("appCostNotes", () => {
  it("says nothing about free software or an unknown license", () => {
    expect(appCostNotes({ licenseKind: "free", homepage: "https://example.org" })).toEqual([]);
    expect(appCostNotes({ licenseKind: "unknown" })).toEqual([]);
  });

  it("tells a proprietary app's visitor to check the publisher's website, linked when known", () => {
    const [note] = appCostNotes({ licenseKind: "proprietary", homepage: "https://example.com/" });
    expect(note.text).toBe(
      "This is proprietary software. It may need a paid license or an account: check the publisher's website first.",
    );
    expect(note.link).toEqual({ phrase: "the publisher's website", url: "https://example.com/" });
    expect(note.text).toContain(note.link?.phrase);
  });

  it("links nothing without a website, or with one that isn't a web address", () => {
    expect(appCostNotes({ licenseKind: "proprietary" })[0].link).toBeUndefined();
    expect(
      appCostNotes({ licenseKind: "proprietary", homepage: "javascript:alert(1)" })[0].link,
    ).toBeUndefined();
  });

  it("mentions in-app purchases, after the license note", () => {
    expect(
      appCostNotes({ licenseKind: "proprietary", inAppPurchases: true }).map((note) => note.id),
    ).toEqual(["proprietary", "in-app-purchases"]);
    expect(appCostNotes({ licenseKind: "free", inAppPurchases: true })).toEqual([
      { id: "in-app-purchases", text: "Offers in-app purchases." },
    ]);
  });
});
