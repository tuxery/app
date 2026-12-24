// What a package's outside checks (catalog's `SourcedPackage.checks`,
// VAUR's review of AUR recipes today) say, reduced to what the install
// drawer shows: one summary line, then one row per checker. Pure,
// unit-tested in package-checks.spec.ts.
//
// Two rules from VAUR's own terms of reuse: the reviewed version is always
// shown (VAUR reviews updates by hand, so it can lag behind the AUR), and a
// review of another version is never presented as covering this one. And
// one of ours: "unsafe" is never shown alone — VAUR also files a recipe
// that merely stopped building there — so a problem always comes with its
// severity and the checker's own findings.

import { unique } from "helpers4/array";
import type { PackageCheck, PackageCheckerId } from "~/catalog-types";

/**
 * Where one check stands for the version listed here:
 * - `ok`: the checker found nothing (or nothing that stopped it publishing);
 * - `issue`: the checker refused to publish it, findings say why;
 * - `pending`: an automated verdict waiting for the checker's human review;
 * - `other-version`: the review covers another version than the one listed.
 */
export type CheckState = "ok" | "issue" | "pending" | "other-version";

export type Severity = "None" | "Low" | "Medium" | "High" | "Critical" | "Unscored";

/** How each checker is credited, as agreed with it. */
export const CHECKERS: Record<PackageCheckerId, { name: string; kind: string }> = {
  vaur: { name: "VAUR", kind: "automated LLM review" },
};

/** VAUR's own labels for its 1-10 danger score (its site's code). */
export function severityOf(score: number | undefined): Severity {
  if (score === undefined) return "Unscored";
  if (score <= 2) return "None";
  if (score <= 4) return "Low";
  if (score <= 6) return "Medium";
  if (score <= 8) return "High";
  return "Critical";
}

/** How strongly to flag an issue: Medium and above is an error, below a warning. */
export function isSevere(score: number | undefined): boolean {
  return score !== undefined && score >= 5;
}

export function checkState(check: PackageCheck, listedVersion: string | undefined): CheckState {
  if (check.version && listedVersion && check.version !== listedVersion) return "other-version";
  if (check.status === "held") return "pending";
  return check.status === "unsafe" ? "issue" : "ok";
}

const SEVERITY_ORDER: Severity[] = ["Unscored", "None", "Low", "Medium", "High", "Critical"];

export interface ChecksSummary {
  /** The line shown closed: "1 check, no issue", "2 checks, 1 issue (Medium)", "Not reviewed for this version". */
  text: string;
  /** The summary's icon and color: the worst state among the checks that cover this version. */
  state: CheckState;
  /** Whether the issue it names is Medium or above. */
  severe: boolean;
  /** Whether the list starts open: only when an issue is named. */
  open: boolean;
}

/**
 * The summary line. Only checks of the listed version count: a review of
 * another version says nothing about this one (the AUR moves on daily), so
 * when none covers it the line says so instead of "1 check". An issue the
 * checker found in that other version is still named — it's likely to be
 * there still.
 */
export function summarizeChecks(
  checks: PackageCheck[],
  listedVersion: string | undefined,
): ChecksSummary | undefined {
  if (checks.length === 0) return undefined;
  const states = checks.map((check) => checkState(check, listedVersion));
  const current = checks.filter((_, i) => states[i] !== "other-version");
  if (current.length === 0) {
    const flagged = checks.filter((check) => check.status === "unsafe");
    if (flagged.length === 0)
      return {
        text: "Not reviewed for this version",
        state: "other-version",
        severe: false,
        open: false,
      };
    const versions = unique(flagged.map((check) => check.version).filter(Boolean)).join(", ");
    return {
      text: `Not reviewed for this version · issue found in ${versions}`,
      state: "issue",
      severe: flagged.some((check) => isSevere(check.score)),
      open: true,
    };
  }
  const count = `${current.length} ${current.length === 1 ? "check" : "checks"}`;
  const currentStates = current.map((check) => checkState(check, listedVersion));
  const issues = current.filter((_, i) => currentStates[i] === "issue");
  if (issues.length > 0) {
    const worst = issues
      .map((check) => severityOf(check.score))
      .reduce((a, b) => (SEVERITY_ORDER.indexOf(b) > SEVERITY_ORDER.indexOf(a) ? b : a));
    const label = `${issues.length} ${issues.length === 1 ? "issue" : "issues"}`;
    return {
      text: `${count}, ${label} (${worst})`,
      state: "issue",
      severe: issues.some((check) => isSevere(check.score)),
      open: true,
    };
  }
  if (currentStates.includes("pending"))
    return { text: `${count}, human review pending`, state: "pending", severe: false, open: false };
  return { text: `${count}, no issue`, state: "ok", severe: false, open: false };
}
