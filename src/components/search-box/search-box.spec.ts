import { describe, expect, it } from "vitest";
import { splitAtTyped } from "./search-box";

describe("splitAtTyped", () => {
  it("cuts the name around what was typed, whatever the case", () => {
    expect(splitAtTyped("Firefox", "fire")).toEqual({ before: "", match: "Fire", after: "fox" });
    expect(splitAtTyped("LibreOffice", " OFFICE ")).toEqual({
      before: "Libre",
      match: "Office",
      after: "",
    });
  });

  it("leaves the name whole when it doesn't contain what was typed (a typo)", () => {
    expect(splitAtTyped("Firefox", "firfo")).toEqual({ before: "Firefox", match: "", after: "" });
    expect(splitAtTyped("Firefox", "")).toEqual({ before: "Firefox", match: "", after: "" });
  });
});
