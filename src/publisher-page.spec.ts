import { describe, expect, it } from "vitest";
import type { SourcedPackage } from "./catalog-types";
import { officialPage, opensOnWebsite } from "./publisher-page";

function pkg(overrides: Partial<SourcedPackage>): SourcedPackage {
  return {
    source: "flatpak-flathub",
    name: "Invented Browser",
    description: "",
    version: "1.0",
    ...overrides,
  };
}

function page(writtenBy: "publisher" | "tuxery"): SourcedPackage {
  return pkg({
    source: "tuxery" as SourcedPackage["source"],
    version: "unknown",
    page: { writtenBy },
  });
}

describe("officialPage", () => {
  it("names the developer as the one who keeps a page its publisher wrote", () => {
    const app = {
      name: "Invented Browser",
      developer: "Invented",
      packages: [pkg({}), page("publisher")],
    };

    expect(officialPage(app)).toEqual({ keptBy: "Invented" });
  });

  it("falls back to the product's name when no developer is known", () => {
    expect(officialPage({ name: "Sample Notes", packages: [page("publisher")] })).toEqual({
      keptBy: "Sample Notes",
    });
  });

  it("isn't official when Tuxery wrote the page, or when there is none", () => {
    expect(
      officialPage({ name: "Sample Notes", packages: [pkg({}), page("tuxery")] }),
    ).toBeUndefined();
    expect(officialPage({ name: "Sample Notes", packages: [pkg({})] })).toBeUndefined();
  });
});

describe("opensOnWebsite", () => {
  it("is true for a page that no store or distribution lists", () => {
    expect(opensOnWebsite({ name: "Sample Notes", packages: [page("publisher")] })).toBe(true);
    expect(opensOnWebsite({ name: "Sample Notes", packages: [page("tuxery")] })).toBe(true);
  });

  it("is false as soon as one source lists a package to install", () => {
    expect(
      opensOnWebsite({ name: "Invented Browser", packages: [pkg({}), page("publisher")] }),
    ).toBe(false);
  });

  it("is false without a page, even when nothing can be installed", () => {
    const metadataOnly = pkg({ source: "deb-debian-appstream" as SourcedPackage["source"] });

    expect(opensOnWebsite({ name: "Invented Browser", packages: [metadataOnly] })).toBe(false);
  });
});
