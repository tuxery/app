import { describe, expect, it } from "vitest";
import {
  closestQuery,
  editDistance,
  normalizeForCompare,
  parseSuggestEntries,
  suggestApps,
} from "~/search-suggest";

// Most prominent first, as catalog publishes them.
const ENTRIES = parseSuggestEntries(
  JSON.stringify([
    ["firefox", "Firefox"],
    ["vlc", "VLC"],
    ["libreoffice", "LibreOffice"],
    ["thunderbird", "Thunderbird"],
    ["chromium", "Chromium Web Browser"],
    ["obs-studio", "OBS Studio"],
    ["gimp", "GIMP"],
    ["gimps", "Gimps"],
    ["firefly", "Firefly"],
  ]),
);

describe("normalizeForCompare", () => {
  it("keeps letters and digits only, lower case, without accents", () => {
    expect(normalizeForCompare("Libre Office")).toBe("libreoffice");
    expect(normalizeForCompare("Déjà Dup Backups")).toBe("dejadupbackups");
    expect(normalizeForCompare("7-Zip")).toBe("7zip");
  });
});

describe("parseSuggestEntries", () => {
  it("reads catalog's [id, name] pairs, with the words of each name", () => {
    expect(ENTRIES[4]).toEqual({
      id: "chromium",
      name: "Chromium Web Browser",
      key: "chromiumwebbrowser",
      words: ["chromium", "browser"],
    });
    // A one-word name has no word besides itself.
    expect(ENTRIES[0]?.words).toEqual([]);
  });

  it("reads the label and the icon when catalog publishes them", () => {
    const [firefox, xz] = parseSuggestEntries(
      JSON.stringify([
        ["firefox", "Firefox", "Web Browsers", "https://example.org/firefox.png"],
        ["xz", "xz", ""],
      ]),
    );
    expect(firefox).toMatchObject({
      label: "Web Browsers",
      icon: "https://example.org/firefox.png",
    });
    expect(xz).not.toHaveProperty("label");
    expect(xz).not.toHaveProperty("icon");
  });

  it("reads anything else as an empty list", () => {
    expect(parseSuggestEntries(undefined)).toEqual([]);
    expect(parseSuggestEntries("not json")).toEqual([]);
    expect(parseSuggestEntries('{"a":1}')).toEqual([]);
    expect(parseSuggestEntries('[["only-id"], [1, 2], "x"]')).toEqual([]);
  });
});

describe("editDistance", () => {
  it("counts inserts, deletes, replacements and swapped neighbours as one edit each", () => {
    expect(editDistance("firefx", "firefox", 2)).toBe(1);
    expect(editDistance("firefoxx", "firefox", 2)).toBe(1);
    expect(editDistance("firefax", "firefox", 2)).toBe(1);
    expect(editDistance("fierfox", "firefox", 2)).toBe(1);
    expect(editDistance("firefox", "firefox", 2)).toBe(0);
  });

  it("gives up past the limit", () => {
    expect(editDistance("firefox", "thunderbird", 2)).toBe(3);
    expect(editDistance("abcdef", "uvwxyz", 2)).toBe(3);
  });
});

describe("closestQuery", () => {
  it("finds the app a typo was meant for", () => {
    expect(closestQuery("firefx", ENTRIES)).toBe("Firefox");
    expect(closestQuery("fierfox", ENTRIES)).toBe("Firefox");
    expect(closestQuery("thunderbrid", ENTRIES)).toBe("Thunderbird");
    expect(closestQuery("obs studoi", ENTRIES)).toBe("OBS Studio");
  });

  it("ignores spaces, case and accents", () => {
    expect(closestQuery("libre ofice", ENTRIES)).toBe("LibreOffice");
    expect(closestQuery("LIBREOFICE", ENTRIES)).toBe("LibreOffice");
  });

  it("prefers the most prominent of two names equally close", () => {
    // One letter from both "GIMP" and "Gimps"... and "gimpp" is listed first as GIMP.
    expect(closestQuery("gimpp", ENTRIES)).toBe("GIMP");
  });

  it("falls back on one word of a name", () => {
    expect(closestQuery("chromum", ENTRIES)).toBe("chromium");
  });

  it("allows one typo in a short word, two in a long one", () => {
    expect(closestQuery("firfx", ENTRIES)).toBeUndefined();
    expect(closestQuery("thundrbrid", ENTRIES)).toBe("Thunderbird");
  });

  it("says nothing for a query too short or too far from any name", () => {
    expect(closestQuery("vlx", ENTRIES)).toBeUndefined();
    expect(closestQuery("xyzzyqq", ENTRIES)).toBeUndefined();
    expect(closestQuery("", ENTRIES)).toBeUndefined();
  });
});

function names(typed: string, limit?: number): string[] {
  return suggestApps(typed, ENTRIES, limit).map((entry) => entry.name);
}

describe("suggestApps", () => {
  it("suggests the names starting with what was typed, most prominent first", () => {
    expect(names("fire")).toEqual(["Firefox", "Firefly"]);
    expect(names("gim")).toEqual(["GIMP", "Gimps"]);
  });

  it("then the names with a word starting with it, then those containing it", () => {
    expect(names("stud")).toEqual(["OBS Studio"]);
    expect(names("brow")).toEqual(["Chromium Web Browser"]);
    expect(names("office")).toEqual(["LibreOffice"]);
  });

  it("forgives one typo from four characters on", () => {
    expect(names("firfo")).toEqual(["Firefox"]);
    expect(names("thnder")).toEqual(["Thunderbird"]);
    expect(names("fxr")).toEqual([]);
  });

  it("waits for two characters, and stops at the limit", () => {
    expect(names("f")).toEqual([]);
    expect(names("fi", 1)).toEqual(["Firefox"]);
  });
});
