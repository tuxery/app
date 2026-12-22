import { component$ } from "@qwik.dev/core";
import {
  LuExternalLink,
  LuShieldAlert,
  LuShieldCheck,
  LuShieldQuestion,
} from "@qwikest/icons/lucide";
import type { PackageCheck } from "~/catalog-types";
import {
  CHECKERS,
  checkState,
  isSevere,
  severityOf,
  summarizeChecks,
  type CheckState,
} from "~/package-checks";

const ICONS: Record<CheckState, typeof LuShieldCheck> = {
  ok: LuShieldCheck,
  issue: LuShieldAlert,
  pending: LuShieldQuestion,
  "other-version": LuShieldQuestion,
};

const Verdict = component$<{ check: PackageCheck; state: CheckState }>(({ check, state }) => {
  const Icon = ICONS[state];
  if (state === "ok")
    return (
      <span class="badge badge-sm badge-success badge-outline gap-1">
        <Icon />
        No issue · {severityOf(check.score)}
      </span>
    );
  if (state === "issue")
    return (
      <span
        class={["badge badge-sm gap-1", isSevere(check.score) ? "badge-error" : "badge-warning"]}
      >
        <Icon />
        Issue · {severityOf(check.score)}
      </span>
    );
  return (
    <span class="badge badge-sm badge-ghost gap-1">
      <Icon />
      {state === "pending" ? "Automated review, human check pending" : "Reviewed another version"}
    </span>
  );
});

/**
 * A package's outside checks (VAUR's review of AUR recipes today), in the
 * install drawer: one summary line, open by default only when a checker
 * found an issue, then one row per checker with its verdict, findings, the
 * version it reviewed and the credit + link agreed with it. Nothing at all
 * when no checker looked at the package — see `~/package-checks`.
 */
export const PackageChecks = component$<{
  checks: PackageCheck[] | undefined;
  version: string | undefined;
}>(({ checks, version }) => {
  const summary = checks && summarizeChecks(checks, version);
  if (!checks || !summary) return null;
  const SummaryIcon = ICONS[summary.state];
  const tone =
    summary.state === "issue"
      ? summary.severe
        ? "text-error"
        : "text-warning"
      : summary.state === "ok"
        ? "text-success"
        : "text-base-content/70";
  return (
    <details class="group" open={summary.state === "issue"}>
      <summary class="text-sm cursor-pointer inline-flex items-center gap-1.5">
        <SummaryIcon class={tone} />
        <span class="font-medium">{summary.text}</span>
        <span class="text-base-content/70 text-xs group-open:hidden">· show</span>
      </summary>
      <ul class="flex flex-col gap-3 mt-2 ml-5 border-l-2 border-base-300 pl-3">
        {checks.map((check) => {
          const state = checkState(check, version);
          const checker = CHECKERS[check.checker];
          return (
            <li key={check.checker} class="flex flex-col gap-1.5">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span class="text-sm">
                  Reviewed by{" "}
                  <a
                    class="link font-medium"
                    href={check.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {checker.name}
                  </a>
                </span>
                <span class="text-xs text-base-content/70">{checker.kind}</span>
                <Verdict check={check} state={state} />
              </div>
              {check.findings && check.findings.length > 0 && (
                <ul class="list-disc ml-5 text-sm">
                  {check.findings.map((finding) => (
                    <li key={finding}>{finding}</li>
                  ))}
                </ul>
              )}
              <p class="text-xs text-base-content/70">
                {check.version &&
                  (state === "other-version" ? (
                    <>
                      Reviewed version <span class="font-mono">{check.version}</span>, listed here{" "}
                      <span class="font-mono">{version}</span>
                    </>
                  ) : (
                    <>
                      Reviewed version <span class="font-mono">{check.version}</span>
                    </>
                  ))}
                {check.version && " · "}
                <a
                  class="link inline-flex items-center gap-0.5"
                  href={check.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Details <LuExternalLink class="text-[10px]" />
                </a>
                {" · "}
                <a class="link" href="/docs/glossary/#checks">
                  What is this?
                </a>
              </p>
            </li>
          );
        })}
      </ul>
    </details>
  );
});
