import { component$, isBrowser, useSignal, useTask$ } from "@qwik.dev/core";
import { LuCheck, LuThumbsUp } from "@qwikest/icons/lucide";
import {
  isVerifiedPackage,
  provenanceInfo,
  type CatalogApp,
  type PackageSourceId,
  type Risk,
} from "~/catalog-types";
import type { CostNote } from "~/cost-notes";
import {
  installWays,
  needsSetup,
  recommendationFor,
  waysForSystem,
  type InstallWay,
} from "~/install-ways";
import { findOsEntry, OS_CATALOG } from "~/os-catalog";
import {
  buildPath,
  editionsOf,
  packagesOf,
  selectEdition,
  selectionLabel,
  versionDescription,
  versionsByEdition,
  type BuildSelection,
} from "~/product-builds";
import { useSettings } from "~/settings";
import { InstallSteps } from "./install-steps";

export type AssistantStep = "os" | "edition" | "version" | "source" | "install";

/** The assistant's state, owned by the page so its buttons can open it on a given step. */
export interface AssistantState {
  open: boolean;
  /** `first`: wherever the questions start for this product and visitor. */
  step: AssistantStep | "first";
  /** The system wasn't chosen when the assistant opened: it asks, and keeps the step once answered. */
  askOs: boolean;
  track: string | undefined;
  risk: Risk | undefined;
  /** The source picked; none yet means the recommended one. */
  wayId: PackageSourceId | undefined;
}

const STEP_LABELS: Record<AssistantStep, string> = {
  os: "Your system",
  edition: "Edition",
  version: "Version",
  source: "Source",
  install: "Install",
};

/** One line of facts under a source: its version, who packages it, what it takes. */
function factsOf(way: InstallWay, setupToDo: boolean): string {
  const version = way.pkg.version && way.pkg.version !== "unknown" ? way.pkg.version : undefined;
  return [
    version && `Version ${version}`,
    isVerifiedPackage(way.pkg) ? "Official, verified" : provenanceInfo(way.pkg.provenance)?.label,
    way.sandboxed && "Sandboxed",
    way.setup
      ? setupToDo
        ? "One-time setup"
        : undefined
      : !way.crossDistro && "Nothing to set up",
  ]
    .filter(Boolean)
    .join(" · ");
}

const OPTION =
  "flex items-start gap-3 text-left rounded-box border p-3.5 min-h-16 transition-colors cursor-pointer";
const OPTION_ON = "border-primary bg-primary/10 ring-1 ring-primary";
const OPTION_OFF = "border-base-300 hover:border-base-content/40";

const Radio = component$<{ on: boolean }>(({ on }) => (
  <span
    class={[
      "mt-0.5 size-5 shrink-0 rounded-full border-2 grid place-items-center",
      on ? "border-primary" : "border-base-content/40",
    ]}
    aria-hidden="true"
  >
    {on && <span class="size-2.5 rounded-full bg-primary" />}
  </span>
));

/**
 * "Help me choose": a pop-up that asks one plain question per step (the
 * system when it isn't known, the edition and version when the product has
 * several, then where to get it from) and ends on how to install. Every
 * step can be reopened from the guide at the top. Steps with a single
 * answer are left out.
 */
export const InstallAssistant = component$<{
  app: Pick<CatalogApp, "id" | "name" | "homepage" | "packages" | "compatibilityWarnings">;
  pageSelection: BuildSelection;
  costs: CostNote[];
  state: AssistantState;
  /** Number of ways on the page's own table, for the link that leads to it. */
  totalWays: number;
  onSeeAll$: () => void;
}>(({ app, pageSelection, costs, state, totalWays, onSeeAll$ }) => {
  const settings = useSettings();
  const dialog = useSignal<HTMLDialogElement>();

  useTask$(({ track }) => {
    const open = track(() => state.open);
    if (!isBrowser) return;
    if (open && !dialog.value?.open) dialog.value?.showModal();
    if (!open && dialog.value?.open) dialog.value.close();
  });

  const os = findOsEntry(settings.osId.value);
  const editions = editionsOf(app.packages);
  const versionsFor = versionsByEdition(app.packages);
  const versions = versionsFor[state.track ?? ""] ?? [];
  const selection: BuildSelection = { track: state.track, risk: state.risk };
  const ways = installWays(packagesOf(app.packages, selection), app.homepage);
  const forSystem = waysForSystem(ways, settings.installGroups.value, os);
  const listed = forSystem.here.length > 0 ? forSystem.here : forSystem.elsewhere;
  const chosen = listed.find((way) => way.id === state.wayId) ?? forSystem.best ?? listed[0];
  const recommendation = recommendationFor(forSystem.here, os, app.packages);

  const steps: AssistantStep[] = [
    ...(state.askOs ? (["os"] as const) : []),
    ...(editions.length > 1 ? (["edition"] as const) : []),
    ...(versions.length > 1 ? (["version"] as const) : []),
    "source",
    "install",
  ];
  const step = state.step !== "first" && steps.includes(state.step) ? state.step : steps[0];
  const index = steps.indexOf(step);
  const answers: Record<AssistantStep, string> = {
    os: os?.label ?? "",
    edition: editions.find((edition) => edition.value === state.track)?.label ?? "",
    version: versions.find((version) => version.value === state.risk)?.label ?? "",
    source: chosen?.label ?? "",
    install: "",
  };
  const onOtherPage = state.track !== pageSelection.track || state.risk !== pageSelection.risk;
  const which = editions.length > 1 || versions.length > 1 ? selectionLabel(selection) : "";

  return (
    <dialog
      ref={dialog}
      class="modal modal-bottom sm:modal-middle"
      aria-label={`Install ${app.name}, step by step`}
      onClose$={() => (state.open = false)}
    >
      {/* One height for every step: a box that grew and shrank with its
          content moved the guide and the buttons under the pointer. The
          step's content scrolls inside when it is longer. */}
      <div class="modal-box sm:max-w-3xl flex flex-col gap-4 h-[85dvh] sm:h-[min(40rem,85dvh)] max-h-none overflow-hidden">
        <div class="flex items-baseline justify-between gap-3">
          <h2 class="text-lg font-bold">Install {app.name}, step by step</h2>
          <form method="dialog">
            <button type="submit" class="link link-primary text-sm">
              Close
            </button>
          </form>
        </div>

        <ol class="flex flex-wrap gap-1.5">
          {steps.map((id, i) => (
            <li key={id}>
              <button
                type="button"
                class={[
                  "flex items-center gap-2 rounded-full border py-1 pl-1.5 pr-3.5 min-h-11 text-left",
                  i === index ? "border-primary ring-1 ring-primary" : "border-base-300",
                ]}
                aria-current={i === index ? "step" : undefined}
                onClick$={() => (state.step = id)}
              >
                <span
                  class={[
                    "size-7 shrink-0 rounded-full grid place-items-center text-xs font-extrabold",
                    i === index
                      ? "bg-primary text-primary-content"
                      : i < index
                        ? "bg-success/20 text-success"
                        : "bg-base-200",
                  ]}
                  aria-hidden="true"
                >
                  {i < index ? <LuCheck /> : i + 1}
                </span>
                <span class="flex flex-col leading-tight">
                  <span class="text-sm font-semibold">{STEP_LABELS[id]}</span>
                  {i < index && answers[id] && (
                    <span class="text-xs text-base-content/70">{answers[id]}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div class="flex-1 min-h-0 overflow-y-auto -m-1 p-1">
          {step === "os" && (
            <div class="flex flex-col gap-2.5">
              <h3 class="text-xl font-extrabold">Which Linux do you use?</h3>
              <p class="text-sm text-base-content/70">
                Asked once, remembered on every page.{" "}
                <a href="/docs/start/#which-linux-do-i-have" class="link">
                  How do I know?
                </a>
              </p>
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {OS_CATALOG.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    class={[
                      OPTION,
                      "items-center min-h-0! py-2.5!",
                      entry.id === os?.id ? OPTION_ON : OPTION_OFF,
                    ]}
                    aria-pressed={entry.id === os?.id}
                    onClick$={() => {
                      settings.osId.value = entry.id;
                      state.wayId = undefined;
                    }}
                  >
                    <Radio on={entry.id === os?.id} />
                    <span class="font-semibold">{entry.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === "edition" && (
            <div class="flex flex-col gap-2.5">
              <h3 class="text-xl font-extrabold">Which edition?</h3>
              <p class="text-sm text-base-content/70">
                Editions are different flavours of {app.name}.
              </p>
              <div class="grid sm:grid-cols-2 gap-2">
                {editions.map((edition) => {
                  const on = edition.value === state.track;
                  const places = new Set(
                    app.packages
                      .filter((pkg) => pkg.track === edition.value)
                      .map((pkg) => pkg.source),
                  ).size;
                  return (
                    <button
                      key={edition.label}
                      type="button"
                      class={[OPTION, on ? OPTION_ON : OPTION_OFF]}
                      aria-pressed={on}
                      onClick$={() => {
                        const next = selectEdition(versionsFor, edition.value, selection);
                        state.track = next.track;
                        state.risk = next.risk;
                        state.wayId = undefined;
                      }}
                    >
                      <Radio on={on} />
                      <span class="flex flex-col gap-0.5 min-w-0">
                        <span class="font-semibold">
                          {edition.label}
                          {edition.value === undefined && (
                            <span class="ml-2 text-xs font-bold text-success">
                              Most people pick this
                            </span>
                          )}
                        </span>
                        {edition.value === undefined && (
                          <span class="text-sm">The regular one.</span>
                        )}
                        <span class="text-xs text-base-content/70">
                          {places === 1 ? "From 1 place" : `From ${places} places`}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === "version" && (
            <div class="flex flex-col gap-2.5">
              <h3 class="text-xl font-extrabold">Which version?</h3>
              <p class="text-sm text-base-content/70">Most people want Stable.</p>
              <div class="grid sm:grid-cols-2 gap-2">
                {versions.map((version) => {
                  const on = version.value === state.risk;
                  return (
                    <button
                      key={version.label}
                      type="button"
                      class={[OPTION, on ? OPTION_ON : OPTION_OFF]}
                      aria-pressed={on}
                      onClick$={() => {
                        state.risk = version.value;
                        state.wayId = undefined;
                      }}
                    >
                      <Radio on={on} />
                      <span class="flex flex-col gap-0.5 min-w-0">
                        <span class="font-semibold">
                          {version.label}
                          {version.value === undefined && (
                            <span class="ml-2 text-xs font-bold text-success">Recommended</span>
                          )}
                        </span>
                        <span class="text-sm">{versionDescription(version.value)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === "source" && (
            <div class="flex flex-col gap-2.5">
              <h3 class="text-xl font-extrabold">Where do you want to get it from?</h3>
              <p class="text-sm text-base-content/70">
                {forSystem.here.length === 0
                  ? os
                    ? `Nothing here is made for ${os.label}. These are for other distributions.`
                    : "No source provides this one."
                  : os
                    ? `These all work on ${os.label}.`
                    : "Choose your system and Tuxery will tell you which option fits best."}
              </p>
              <div class="grid sm:grid-cols-2 gap-2">
                {listed.map((way) => {
                  const on = way.id === chosen?.id;
                  const recommended = recommendation && way.id === forSystem.best?.id;
                  return (
                    <button
                      key={way.id}
                      type="button"
                      class={[OPTION, on ? OPTION_ON : OPTION_OFF]}
                      aria-pressed={on}
                      onClick$={() => (state.wayId = way.id)}
                    >
                      <Radio on={on} />
                      <span class="flex flex-col gap-0.5 min-w-0">
                        <span class="font-semibold flex flex-wrap items-center gap-x-2">
                          {way.label}
                          {recommended && (
                            <span class="inline-flex items-center gap-1 text-xs font-bold text-success">
                              <LuThumbsUp aria-hidden="true" />
                              {recommendation.badge}
                            </span>
                          )}
                        </span>
                        <span class="text-sm">
                          {(recommended && recommendation.reason) || way.pros}
                        </span>
                        <span class="text-xs text-base-content/70">
                          {factsOf(way, needsSetup(way, settings.installGroups.value, os))}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === "install" && (
            <div class="flex flex-col gap-3">
              <div>
                <h3 class="text-xl font-extrabold">
                  {chosen ? `Install ${app.name} from ${chosen.label}` : `Install ${app.name}`}
                </h3>
                <p class="text-sm text-base-content/70">
                  {[which, os && `on ${os.label}`].filter(Boolean).join(" · ")}
                </p>
              </div>
              {costs.map((note) => {
                const [before, after] = note.link ? note.text.split(note.link.phrase) : [note.text];
                return (
                  <p key={note.id} class="text-sm text-base-content/70">
                    {before}
                    {note.link && (
                      <a href={note.link.url} class="link" target="_blank" rel="noopener">
                        {note.link.phrase}
                      </a>
                    )}
                    {after}
                  </p>
                );
              })}
              {chosen ? (
                <div class="max-w-xl">
                  <InstallSteps
                    key={`${chosen.id}:${chosen.pkg.name}`}
                    way={chosen}
                    setupToDo={needsSetup(chosen, settings.installGroups.value, os)}
                    compatWarnings={app.compatibilityWarnings}
                  />
                </div>
              ) : (
                <p class="text-sm text-base-content/70">
                  No source Tuxery reads provides this one. Check the project's website.
                </p>
              )}
              {onOtherPage && (
                <p class="text-sm">
                  <a href={buildPath(app.id, selection)} class="link link-primary">
                    Open the page of {app.name} {selectionLabel(selection)}
                  </a>
                </p>
              )}
              <p class="text-sm text-base-content/70">
                Not sure what to do?{" "}
                <a href="/docs/install/" class="link link-primary">
                  See how to install an app
                </a>
              </p>
            </div>
          )}
        </div>

        <div class="flex flex-wrap items-center gap-3">
          {index > 0 && (
            <button type="button" class="btn" onClick$={() => (state.step = steps[index - 1])}>
              Back
            </button>
          )}
          <span class="flex-1" />
          {step === "install" ? (
            totalWays > 1 && (
              <button
                type="button"
                class="link link-primary text-sm"
                onClick$={() => {
                  state.open = false;
                  return onSeeAll$();
                }}
              >
                See all {totalWays} ways to install
              </button>
            )
          ) : (
            <button
              type="button"
              class="btn btn-primary"
              disabled={step === "os" && !os}
              onClick$={() => (state.step = steps[index + 1])}
            >
              {index === steps.length - 2 ? "Show how to install" : "Next"}
            </button>
          )}
        </div>
      </div>
      <form method="dialog" class="modal-backdrop">
        <button type="submit" aria-label="Close">
          close
        </button>
      </form>
    </dialog>
  );
});
