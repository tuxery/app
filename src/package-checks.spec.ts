import { describe, expect, it } from "vitest";
import type { PackageCheck } from "~/catalog-types";
import { checkState, severityOf, summarizeChecks } from "~/package-checks";

// Real VAUR reviews, 2026-12-21.
const zenBin: PackageCheck = {
  checker: "vaur",
  version: "1.27.1b-1",
  status: "safe",
  score: 2,
  url: "https://vaur.butterfly.so/packages/zen-browser-bin",
};
const organicMaps: PackageCheck = {
  checker: "vaur",
  version: "2026.12.02_5-2",
  status: "unsafe",
  score: 5,
  findings: [
    "Installs its shared maps folder with 777 permissions, so any local user can replace or delete other users' maps.",
  ],
  url: "https://vaur.butterfly.so/packages/organicmaps",
};
const twilight: PackageCheck = {
  checker: "vaur",
  version: "1.27t.20261215-1",
  status: "unsafe",
  score: 3,
  findings: [
    "Upstream's rolling release has moved on and the checksums no longer match, so it won't build.",
  ],
  url: "https://vaur.butterfly.so/packages/zen-browser-twilight-bin",
};
const telegramGit: PackageCheck = {
  checker: "vaur",
  version: "7.4.4.r0.gbf4f714-1",
  status: "held",
  score: 2,
  url: "https://vaur.butterfly.so/packages/telegram-desktop-git",
};

describe("severityOf", () => {
  it("uses VAUR's own labels", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(severityOf)).toEqual([
      "None",
      "None",
      "Low",
      "Low",
      "Medium",
      "Medium",
      "High",
      "High",
      "Critical",
      "Critical",
    ]);
    expect(severityOf(undefined)).toBe("Unscored");
  });
});

describe("checkState", () => {
  it("reads the verdict for the listed version", () => {
    expect(checkState(zenBin, "1.27.1b-1")).toBe("ok");
    expect(checkState(organicMaps, "2026.12.02_5-2")).toBe("issue");
    expect(checkState(telegramGit, "7.4.4.r0.gbf4f714-1")).toBe("pending");
  });

  it("never lets a review of another version stand for this one", () => {
    expect(checkState(zenBin, "1.24.3b-1")).toBe("other-version");
    expect(checkState(organicMaps, "2026.12.09_1-1")).toBe("other-version");
  });

  it("trusts the verdict when either side has no version to compare", () => {
    expect(checkState({ ...zenBin, version: undefined }, "1.27.1b-1")).toBe("ok");
    expect(checkState(zenBin, undefined)).toBe("ok");
  });
});

describe("summarizeChecks", () => {
  it("says nothing without checks", () => {
    expect(summarizeChecks([], "1")).toBeUndefined();
  });

  it("summarizes one check of the listed version", () => {
    expect(summarizeChecks([zenBin], "1.27.1b-1")).toEqual({
      text: "1 check, no issue",
      state: "ok",
      severe: false,
      open: false,
    });
    expect(summarizeChecks([organicMaps], "2026.12.02_5-2")).toEqual({
      text: "1 check, 1 issue (Medium)",
      state: "issue",
      severe: true,
      open: true,
    });
    expect(summarizeChecks([twilight], "1.27t.20261215-1")).toEqual({
      text: "1 check, 1 issue (Low)",
      state: "issue",
      severe: false,
      open: true,
    });
    expect(summarizeChecks([telegramGit], "7.4.4.r0.gbf4f714-1")?.text).toBe(
      "1 check, human review pending",
    );
  });

  it("never counts a review of another version as a check", () => {
    // Unciv on 2026-12-24: we listed 5.0.7-0, VAUR had reviewed 5.0.8-0.
    expect(summarizeChecks([zenBin], "1.24.3b-1")).toEqual({
      text: "Not reviewed for this version",
      state: "other-version",
      severe: false,
      open: false,
    });
  });

  it("still names an issue found in another version", () => {
    expect(summarizeChecks([twilight], "1.28t.20261217-1")).toEqual({
      text: "Not reviewed for this version · issue found in 1.27t.20261215-1",
      state: "issue",
      severe: false,
      open: true,
    });
  });

  it("counts only the checks of the listed version among several", () => {
    const summary = summarizeChecks(
      [twilight, { ...organicMaps, version: undefined }, zenBin],
      "1.27t.20261215-1",
    );
    expect(summary?.text).toBe("2 checks, 2 issues (Medium)");
    expect(summary?.severe).toBe(true);
  });
});
