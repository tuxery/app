import { describe, expect, it } from "vitest";
import { isMissingTable, toCatalogApp } from "~/catalog";

const row = (overrides: Record<string, unknown> = {}) => ({
  id: "demo",
  name: "Demo",
  short_description: "A demo app",
  category: "Utilities",
  packages_json: "[]",
  ...overrides,
});

describe("toCatalogApp", () => {
  it("keeps the http(s) URLs a source published", () => {
    const app = toCatalogApp(
      row({
        homepage: "https://demo.example/",
        icon_url: "https://demo.example/icon.png",
        screenshots_json: JSON.stringify(["https://demo.example/1.png"]),
        videos_json: JSON.stringify(["https://demo.example/1.webm"]),
        links_json: JSON.stringify({ bugtracker: "https://demo.example/bugs" }),
        packages_json: JSON.stringify([
          { source: "pacman-aur", name: "demo", homepage: "http://demo.example/aur" },
        ]),
      }),
    );
    expect(app.homepage).toBe("https://demo.example/");
    expect(app.iconUrl).toBe("https://demo.example/icon.png");
    expect(app.screenshots).toEqual(["https://demo.example/1.png"]);
    expect(app.videos).toEqual(["https://demo.example/1.webm"]);
    expect(app.links).toEqual({ bugtracker: "https://demo.example/bugs" });
    expect(app.packages[0]?.homepage).toBe("http://demo.example/aur");
  });

  it("hands no page a URL that isn't http(s)", () => {
    const app = toCatalogApp(
      row({
        homepage: "javascript:alert(document.domain)",
        icon_url: "data:image/svg+xml,<svg onload=alert(1)>",
        screenshots_json: JSON.stringify(["javascript:alert(1)", "https://demo.example/1.png"]),
        videos_json: JSON.stringify(["data:text/html,x"]),
        links_json: JSON.stringify({ donation: "javascript:alert(1)", help: "www.demo.example" }),
        packages_json: JSON.stringify([
          { source: "pacman-aur", name: "demo", homepage: "javascript:alert(1)" },
          { source: "vendor-repos", name: "demo", homepage: "www.demo.example" },
          { source: "deb-debian", name: "demo" },
        ]),
      }),
    );
    expect(app.homepage).toBeUndefined();
    expect(app.iconUrl).toBeUndefined();
    expect(app.screenshots).toEqual(["https://demo.example/1.png"]);
    expect(app.videos).toEqual([]);
    expect(app.links).toEqual({});
    expect(app.packages.map((pkg) => pkg.homepage)).toEqual([undefined, undefined, undefined]);
    expect(app.packages.map((pkg) => pkg.name)).toEqual(["demo", "demo", "demo"]);
  });

  it("reads where the screenshots come from, in either shape", () => {
    const from = (value: unknown) =>
      toCatalogApp(row({ screenshots_origin_json: JSON.stringify(value) })).screenshotsOrigin;
    expect(from({ source: "flatpak-flathub" })).toEqual({ source: "flatpak-flathub" });
    expect(from({ page: "https://demo.example/shots", automatic: true })).toEqual({
      page: "https://demo.example/shots",
      automatic: true,
    });
    expect(from({ page: "https://demo.example/shots" })).toEqual({
      page: "https://demo.example/shots",
    });
    expect(from({ page: "javascript:alert(1)", automatic: true })).toBeUndefined();
    expect(from("flathub")).toBeUndefined();
    // A dataset published before the column existed.
    expect(toCatalogApp(row({})).screenshotsOrigin).toBeUndefined();
  });

  it("reads empty columns as absent", () => {
    const app = toCatalogApp(row({ homepage: null, icon_url: null }));
    expect(app.homepage).toBeUndefined();
    expect(app.screenshots).toBeUndefined();
    expect(app.links).toBeUndefined();
    expect(app.packages).toEqual([]);
  });

  it("reads the age bracket column as one of the brackets only", () => {
    expect(toCatalogApp(row({ age_bracket: 12 })).ageBracket).toBe(12);
    expect(toCatalogApp(row({ age_bracket: null })).ageBracket).toBeUndefined();
    expect(toCatalogApp(row({ age_bracket: 13 })).ageBracket).toBeUndefined();
    // A dataset published before the column.
    expect(toCatalogApp(row({})).ageBracket).toBeUndefined();
  });
});

describe("isMissingTable", () => {
  it("recognizes SQLite's missing-table error for that table only", () => {
    const error = new Error("SQLITE_ERROR: no such table: id_aliases");
    expect(isMissingTable(error, "id_aliases")).toBe(true);
    expect(isMissingTable(error, "apps")).toBe(false);
    expect(isMissingTable(new Error("fetch failed"), "id_aliases")).toBe(false);
    expect(isMissingTable("no such table: id_aliases", "id_aliases")).toBe(false);
  });
});
