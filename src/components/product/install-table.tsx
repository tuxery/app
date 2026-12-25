import { $, component$, useSignal } from "@qwik.dev/core";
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
  buildPath,
  otherSelections,
  packagesOf,
  selectionLabel,
  type BuildSelection,
} from "~/product-builds";
import { useSettings } from "~/settings";
import type { AssistantState } from "./install-assistant";
import { CommandLine, DeepLinkButton, InstallSteps } from "./install-steps";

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
  const action = mainAction(way, setupToDo);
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
              title="Flathub has checked who publishes this app"
            >
              <LuBadgeCheck aria-hidden="true" />
              Official, verified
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
 * folded. For people who know what they want; the assistant is one link
 * away for the others.
 */
export const InstallTable = component$<{
  app: Pick<CatalogApp, "id" | "name" | "homepage" | "packages" | "compatibilityWarnings">;
  selection: BuildSelection;
  assistant: AssistantState;
}>(({ app, selection, assistant }) => {
  const settings = useSettings();
  const showElsewhere = useSignal(false);
  const os = findOsEntry(settings.osId.value);
  const selected = packagesOf(app.packages, selection);
  const ways = installWays(selected, app.homepage);
  const { here, elsewhere, best } = waysForSystem(ways, settings.installGroups.value, os);
  const recommendation = recommendationFor(here, os, app.packages);
  const ordered = [...here.filter((way) => way === best), ...here.filter((way) => way !== best)];
  // Platforms that only have other editions or versions of this product
  // (Debian ships Firefox ESR, not Firefox): linked, so the default page
  // never reads as "not on Debian".
  const elsewhereBuilds = installWays(
    app.packages.filter((pkg) => !selected.includes(pkg)),
    app.homepage,
  )
    .filter((way) => !ways.some((shown) => shown.id === way.id))
    .map((way): [string, BuildSelection[]] => [
      way.label,
      otherSelections(
        app.packages.filter((pkg) => pkg.source === way.id),
        selection,
      ),
    ]);
  const isDefault = !selection.track && !selection.risk;
  const openAssistant = $(() => {
    assistant.track = selection.track;
    assistant.risk = selection.risk;
    assistant.wayId = undefined;
    assistant.askOs = !settings.osId.value;
    assistant.step = "first";
    assistant.open = true;
  });

  return (
    <section class="flex flex-col gap-4">
      <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 class="text-xl font-bold">
          {ways.length === 1 ? "1 way" : `${ways.length} ways`} to install {app.name}
          {isDefault ? "" : ` ${selectionLabel(selection)}`}
        </h2>
        <p class="text-sm text-base-content/70">
          {os ? `Shown for ${os.label}. ` : "Tuxery doesn't know your system yet. "}
          <a href="/settings/?tab=os" class="link link-primary">
            {os ? "Change" : "Choose your system"}
          </a>
        </p>
      </div>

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
                key={way.id}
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

      {elsewhereBuilds.length > 0 && (
        <div class="flex flex-col gap-1.5 text-sm">
          <p class="text-base-content/70">In other editions or versions of {app.name}:</p>
          {elsewhereBuilds.map(([label, selections]) => (
            <p key={label} class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span class="font-medium">{label}</span>
              {selections.map((other) => (
                <a
                  key={buildPath(app.id, other)}
                  href={buildPath(app.id, other)}
                  class="link link-primary"
                >
                  {selectionLabel(other)}
                </a>
              ))}
            </p>
          ))}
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
        <li>"Open in your software center" starts the install on your computer</li>
      </ul>
      <p class="text-sm text-base-content/70">
        Not sure which one to take?{" "}
        <button type="button" class="link link-primary" onClick$={openAssistant}>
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
