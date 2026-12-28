import { $, component$, useSignal, type Signal } from "@qwik.dev/core";
import {
  LuBadgeCheck,
  LuExternalLink,
  LuShield,
  LuThumbsUp,
  LuWrench,
} from "@qwikest/icons/lucide";
import { isVerifiedPackage, provenanceInfo, type CatalogApp } from "~/catalog-types";
import {
  installWays,
  mainAction,
  needsSetup,
  recommendationFor,
  waysForSystem,
  type InstallWay,
} from "~/install-ways";
import { findOsEntry } from "~/os-catalog";
import {
  editionsOf,
  packagesOf,
  selectionLabel,
  versionsOf,
  type BuildSelection,
} from "~/product-builds";
import { useSettings } from "~/settings";
import type { HelperState } from "./install-helper";
import { CommandLine, DeepLinkButton, InstallSteps } from "./install-steps";

/** How many ways the page shows before the whole table is asked for. */
const SHORTLIST = 3;

const COLUMNS =
  "md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(0,1.6fr)_minmax(0,1fr)_3.5rem_8.5rem_minmax(0,2.6fr)] md:items-center md:gap-x-4";

/**
 * One way to install, as a table row on a wide screen and a small card on
 * a phone. What doesn't fit a row (the one-time setup, an outside review,
 * the source's other builds) opens under it.
 */
const WayRow = component$<{
  way: InstallWay;
  setupToDo: boolean;
  tag?: string;
  recommended?: boolean;
  compatWarnings?: CatalogApp["compatibilityWarnings"];
}>(({ way, setupToDo, tag, recommended, compatWarnings }) => {
  const open = useSignal(false);
  const action = mainAction(way);
  const verified = isVerifiedPackage(way.pkg);
  const provenance = provenanceInfo(way.pkg.provenance);
  const version = way.pkg.version && way.pkg.version !== "unknown" ? way.pkg.version : undefined;
  const hasMore =
    setupToDo ||
    way.otherBuilds.length > 0 ||
    Boolean(way.pkg.checks?.length) ||
    Boolean(way.websiteLink) ||
    Boolean(compatWarnings?.some((warning) => warning.source === way.id));

  return (
    <li class={["border-t border-base-300 first:border-t-0", recommended && "bg-primary/5"]}>
      <div class={["flex flex-col gap-2 px-4 py-3", COLUMNS]}>
        <div class="min-w-0">
          <p class="font-semibold">{way.label}</p>
          {tag && (
            <p
              class={[
                "text-xs inline-flex items-center gap-1",
                recommended ? "font-bold text-success" : "text-base-content/70",
              ]}
            >
              {recommended && <LuThumbsUp aria-hidden="true" />}
              {tag}
            </p>
          )}
        </div>
        <div class="min-w-0 text-sm">
          <span class="md:hidden text-base-content/70">Packaged by: </span>
          {verified ? (
            <a
              href="/docs/glossary/#verified"
              class="badge badge-success badge-outline badge-sm gap-1"
              title="The project's own build. Flathub has checked who publishes it."
            >
              <LuBadgeCheck aria-hidden="true" />
              Verified
            </a>
          ) : provenance ? (
            <span title={provenance.tip}>{provenance.label}</span>
          ) : (
            <span class="text-base-content/70">Not stated</span>
          )}
        </div>
        <div class="min-w-0 text-sm">
          <span class="md:hidden text-base-content/70">Version: </span>
          <span class="font-mono text-xs break-all">{version ?? "—"}</span>
        </div>
        <div class="flex items-center gap-2 text-base-content/70">
          {way.sandboxed && (
            <span title="Sandboxed: runs apart from the rest of your system">
              <LuShield aria-hidden="true" />
              <span class="sr-only">Sandboxed</span>
            </span>
          )}
          {setupToDo && (
            <span title="Needs a one-time setup">
              <LuWrench aria-hidden="true" />
              <span class="sr-only">Needs a one-time setup</span>
            </span>
          )}
        </div>
        <div>
          {action.kind === "install" && (
            <DeepLinkButton
              url={action.url}
              needsFrame={action.needsFrame}
              class="btn btn-primary btn-sm"
              label="Install"
            />
          )}
          {action.kind === "page" && (
            <a
              href={action.url}
              class="btn btn-primary btn-sm gap-1.5"
              target="_blank"
              rel="noopener"
            >
              {action.label}
              <LuExternalLink aria-hidden="true" />
            </a>
          )}
        </div>
        <div class="min-w-0 flex flex-col gap-1">
          {way.command && <CommandLine command={way.command} clip />}
          {hasMore && (
            <button
              type="button"
              class="link link-primary text-xs self-start"
              aria-expanded={open.value}
              onClick$={() => (open.value = !open.value)}
            >
              {open.value ? "Hide the details" : setupToDo ? "What to do first" : "More details"}
            </button>
          )}
        </div>
      </div>
      {open.value && (
        <div class="px-4 pb-4 max-w-xl">
          <InstallSteps way={way} setupToDo={setupToDo} compatWarnings={compatWarnings} />
        </div>
      )}
    </li>
  );
});

/**
 * "All ways to install": every source of the edition and version the page
 * shows, the recommended one first, the ones for other distributions
 * folded. For people who know what they want; the helper is one link
 * away for the others.
 */
export const InstallTable = component$<{
  app: Pick<CatalogApp, "id" | "name" | "homepage" | "packages" | "compatibilityWarnings">;
  selection: BuildSelection;
  helper: HelperState;
}>(({ app, selection, helper }) => {
  const settings = useSettings();
  const showElsewhere = useSignal(false);
  const os = findOsEntry(settings.osId.value);
  // The table holds every edition and version of the product: the page
  // itself shows one, so this is where the others are picked.
  const track = useSignal(selection.track);
  const risk = useSignal(selection.risk);
  const shown: BuildSelection = { track: track.value, risk: risk.value };
  const combinations = editionsOf(app.packages).flatMap((edition) =>
    versionsOf(app.packages, edition.value).map((version): BuildSelection => ({
      track: edition.value,
      risk: version.value,
    })),
  );
  const ways = installWays(packagesOf(app.packages, shown), app.homepage);
  const { here, elsewhere, best } = waysForSystem(ways, settings.installGroups.value, os);
  const recommendation = recommendationFor(here, os, app.packages);
  const ordered = [...here.filter((way) => way === best), ...here.filter((way) => way !== best)];
  const openHelper = $(() => {
    helper.track = track.value;
    helper.risk = risk.value;
    helper.wish = "simple";
    helper.stuck = false;
    helper.open = true;
  });

  return (
    <section class="flex flex-col gap-4">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 class="text-xl font-bold">
          {ways.length === 1 ? "1 way" : `${ways.length} ways`} to install {app.name}
          {combinations.length > 1 ? ` ${selectionLabel(shown)}` : ""}
        </h2>
        <p class="text-sm text-base-content/70">
          {os ? `Shown for ${os.label}. ` : "Tuxery doesn't know your system yet. "}
          <a href="/settings/?tab=os" class="link link-primary">
            {os ? "Change" : "Choose your system"}
          </a>
        </p>
      </div>

      {combinations.length > 1 && (
        <fieldset class="flex flex-wrap items-center gap-1.5">
          <legend class="sr-only">Edition and version</legend>
          <span class="text-sm text-base-content/70 mr-1" aria-hidden="true">
            Edition and version:
          </span>
          {combinations.map((combination) => {
            const on = combination.track === track.value && combination.risk === risk.value;
            const next = { track: combination.track, risk: combination.risk };
            return (
              <button
                key={selectionLabel(combination)}
                type="button"
                class={["btn btn-sm", on ? "btn-primary" : "btn-outline"]}
                aria-pressed={on}
                onClick$={() => {
                  track.value = next.track;
                  risk.value = next.risk;
                }}
              >
                {selectionLabel(combination)}
              </button>
            );
          })}
        </fieldset>
      )}

      {ways.length === 0 ? (
        <p class="text-base-content/70">
          No source Tuxery reads provides this one. Check the project's website.
        </p>
      ) : (
        <div class="rounded-box border border-base-300 bg-base-100 overflow-hidden">
          <div
            class={[
              "hidden px-4 py-2 border-b border-base-300 text-xs font-semibold uppercase tracking-wide text-base-content/70",
              COLUMNS,
            ]}
            aria-hidden="true"
          >
            <span>Way</span>
            <span>Packaged by</span>
            <span>Version</span>
            <span />
            <span>Install</span>
            <span>Or in a terminal</span>
          </div>
          <ul aria-label="Ways to install">
            {ordered.map((way) => (
              <WayRow
                key={`${way.id}:${way.pkg.name}`}
                way={way}
                setupToDo={needsSetup(way, settings.installGroups.value, os)}
                recommended={way === best && recommendation !== undefined}
                tag={
                  way === best && recommendation
                    ? recommendation.badge
                    : way.crossDistro
                      ? "Works on every distribution"
                      : undefined
                }
                compatWarnings={app.compatibilityWarnings}
              />
            ))}
            {showElsewhere.value &&
              elsewhere.map((way) => (
                <WayRow
                  key={way.id}
                  way={way}
                  setupToDo={needsSetup(way, settings.installGroups.value, os)}
                  tag={way.crossDistro ? "Hidden in your settings" : "Other distribution"}
                  compatWarnings={app.compatibilityWarnings}
                />
              ))}
          </ul>
          {elsewhere.length > 0 && (
            <button
              type="button"
              class="w-full border-t border-base-300 bg-base-200 px-4 py-3 text-left text-sm font-semibold text-primary min-h-12"
              aria-expanded={showElsewhere.value}
              onClick$={() => (showElsewhere.value = !showElsewhere.value)}
            >
              {showElsewhere.value ? "Hide" : "Show"} the{" "}
              {elsewhere.length === 1 ? "way" : `${elsewhere.length} ways`} for other distributions
            </button>
          )}
        </div>
      )}

      <ul class="flex flex-wrap gap-x-6 gap-y-1 text-xs text-base-content/70">
        <li class="inline-flex items-center gap-1.5">
          <LuShield aria-hidden="true" />
          Sandboxed: runs apart from the rest of your system
        </li>
        <li class="inline-flex items-center gap-1.5">
          <LuWrench aria-hidden="true" />
          Needs a one-time setup
        </li>
        <li>"Install" opens the software center on your computer</li>
      </ul>
      <p class="text-sm text-base-content/70">
        Not sure which one to take?{" "}
        <button type="button" class="link link-primary" onClick$={openHelper}>
          Help me choose
        </button>{" "}
        or{" "}
        <a href="/docs/install/" class="link link-primary">
          see how to install an app
        </a>
        .
      </p>
    </section>
  );
});

/**
 * "Ways to install": the three that fit the visitor's system best, each
 * with one sentence and one thing to do. The whole table (every source,
 * versions, who packages it, other distributions) is one button away,
 * for the people who want to compare.
 */
export const WaysToInstall = component$<{
  app: Pick<CatalogApp, "id" | "name" | "homepage" | "packages" | "compatibilityWarnings">;
  selection: BuildSelection;
  helper: HelperState;
  expanded: Signal<boolean>;
}>(({ app, selection, helper, expanded }) => {
  const settings = useSettings();
  const os = findOsEntry(settings.osId.value);
  const ways = installWays(packagesOf(app.packages, selection), app.homepage);
  const { here, elsewhere, best } = waysForSystem(ways, settings.installGroups.value, os);
  const recommendation = recommendationFor(here, os, app.packages);
  const listed = here.length > 0 ? here : elsewhere;
  const shown = [
    ...listed.filter((way) => way === best),
    ...listed.filter((way) => way !== best),
  ].slice(0, SHORTLIST);

  if (expanded.value) {
    return (
      <div class="flex flex-col gap-3">
        <InstallTable app={app} selection={selection} helper={helper} />
        <button
          type="button"
          class="link link-primary self-start text-sm font-semibold"
          onClick$={() => (expanded.value = false)}
        >
          Show fewer
        </button>
      </div>
    );
  }
  return (
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        {os && here.length > 0 ? `Ways to install on ${os.label}` : "Ways to install"}
      </h2>
      {shown.length === 0 ? (
        <p class="text-base-content/70">
          No source Tuxery reads provides this one. Check the project's website.
        </p>
      ) : (
        <ul class="rounded-box border border-base-300 bg-base-100 overflow-hidden">
          {shown.map((way) => {
            const action = mainAction(way);
            const recommended = way === best && recommendation !== undefined;
            return (
              <li
                key={way.id}
                class={[
                  "grid gap-x-4 gap-y-1.5 items-center px-4 py-3 border-t border-base-300 first:border-t-0 md:grid-cols-[12rem_minmax(0,1fr)_auto]",
                  recommended && "bg-primary/5",
                ]}
              >
                <div class="min-w-0">
                  <p class="font-semibold">{way.label}</p>
                  {recommended && (
                    <p class="text-xs font-bold text-success">{recommendation.badge}</p>
                  )}
                </div>
                <p class="text-sm text-base-content/70">
                  {(recommended && recommendation.reason) || way.pros}
                </p>
                <div class="min-w-0 md:max-w-64">
                  {action.kind === "install" && (
                    <DeepLinkButton
                      url={action.url}
                      needsFrame={action.needsFrame}
                      class="btn btn-sm btn-outline"
                      label="Install"
                    />
                  )}
                  {action.kind === "page" && (
                    <a
                      href={action.url}
                      class="btn btn-sm btn-outline gap-1.5"
                      target="_blank"
                      rel="noopener"
                    >
                      {action.label}
                      <LuExternalLink aria-hidden="true" />
                    </a>
                  )}
                  {action.kind === "steps" && way.command && (
                    <CommandLine command={way.command} clip />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {ways.length > 0 && (
        <button
          type="button"
          class="link link-primary self-start text-sm font-semibold"
          onClick$={() => (expanded.value = true)}
        >
          {ways.length === 1
            ? "Show its details"
            : `Show all ${ways.length} ways, with their details`}
        </button>
      )}
    </section>
  );
});
