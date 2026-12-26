import { component$, isBrowser, useSignal, useTask$ } from "@qwik.dev/core";
import { LuShield, LuTerminal, LuThumbsUp } from "@qwikest/icons/lucide";
import type { CatalogApp, Risk } from "~/catalog-types";
import type { CostNote } from "~/cost-notes";
import { installWays, needsSetup, recommendationFor, waysForSystem } from "~/install-ways";
import { findOsEntry, OS_CATALOG } from "~/os-catalog";
import {
  editionsOf,
  packagesOf,
  selectEdition,
  versionsByEdition,
  type BuildSelection,
} from "~/product-builds";
import { useSettings } from "~/settings";
import { InstallSteps } from "./install-steps";

/** What the visitor says matters most: each one leads to one way to install. */
export type Wish = "simple" | "apart" | "terminal";

/** The helper's state, owned by the page so its buttons can open it on a given answer. */
export interface HelperState {
  open: boolean;
  wish: Wish;
  /** The edition and version it answers for: the page's own until the visitor picks another. */
  track: string | undefined;
  risk: Risk | undefined;
}

const WISH =
  "flex flex-col items-start gap-1 text-left rounded-box border p-3.5 min-h-28 cursor-pointer";
const WISH_ON = "border-primary bg-primary/10 ring-1 ring-primary";
const WISH_OFF = "border-base-300 hover:border-base-content/40";

/**
 * "Help me choose": one question, "What matters most to you?", instead of
 * a tour of the sources. Each answer names one way to install and shows
 * what to do, in the same pop-up: the simplest for the visitor's system,
 * the one kept apart from the rest of the system, or a command to paste.
 * The pop-up keeps one size whatever the answer.
 */
export const InstallHelper = component$<{
  app: Pick<CatalogApp, "id" | "name" | "homepage" | "packages" | "compatibilityWarnings">;
  costs: CostNote[];
  state: HelperState;
  totalWays: number;
  onSeeAll$: () => void;
}>(({ app, costs, state, totalWays, onSeeAll$ }) => {
  const settings = useSettings();
  const dialog = useSignal<HTMLDialogElement>();

  useTask$(({ track }) => {
    const open = track(() => state.open);
    if (!isBrowser) return;
    if (open && !dialog.value?.open) dialog.value?.showModal();
    if (!open && dialog.value?.open) dialog.value.close();
  });

  const os = findOsEntry(settings.osId.value);
  const selection: BuildSelection = { track: state.track, risk: state.risk };
  const editions = editionsOf(app.packages);
  const versionsFor = versionsByEdition(app.packages);
  const versions = versionsFor[state.track ?? ""] ?? [];
  const ways = installWays(packagesOf(app.packages, selection), app.homepage);
  const forSystem = waysForSystem(ways, settings.installGroups.value, os);
  const listed = forSystem.here.length > 0 ? forSystem.here : forSystem.elsewhere;
  const best = forSystem.best ?? listed[0];
  const recommendation = forSystem.best
    ? recommendationFor(forSystem.here, os, app.packages)
    : undefined;
  // "Kept apart" only when it names another way than the simplest one.
  const apart = listed.find((way) => way.sandboxed && way !== best);
  const withCommand = best?.command ? best : listed.find((way) => way.command);
  const wishes = [
    {
      id: "simple" as const,
      title: "Keep it simple",
      say: os ? `What ${os.label} recommends` : "What works on every Linux",
      Icon: LuThumbsUp,
      way: best,
    },
    {
      id: "apart" as const,
      title: "Keep it apart",
      say: "It can't touch the rest of my system",
      Icon: LuShield,
      way: apart,
    },
    {
      id: "terminal" as const,
      title: "Use a terminal",
      say: "I'd rather paste a command",
      Icon: LuTerminal,
      way: withCommand,
    },
  ].filter((wish) => wish.way !== undefined);
  const current = wishes.find((wish) => wish.id === state.wish) ?? wishes[0];
  const way = current?.way;
  return (
    <dialog
      ref={dialog}
      class="modal modal-bottom sm:modal-middle"
      aria-label={`Help me choose how to install ${app.name}`}
      onClose$={() => (state.open = false)}
    >
      {/* One height for every answer: a box that grew and shrank moved the
          choices under the pointer. The answer scrolls inside when it is
          longer. */}
      <div class="modal-box sm:max-w-2xl flex flex-col gap-4 h-[85dvh] sm:h-[min(38rem,85dvh)] max-h-none overflow-hidden">
        <div class="flex items-baseline justify-between gap-3">
          <h2 class="text-xl font-extrabold">What matters most to you?</h2>
          <form method="dialog">
            <button type="submit" class="link link-primary text-sm">
              Close
            </button>
          </form>
        </div>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label class="flex items-center gap-2">
            <span class="text-base-content/70">
              {os ? "Your Linux" : "Which Linux do you use?"}
            </span>
            <select
              class="select select-sm w-auto"
              aria-label="Your Linux"
              onChange$={(_, element) => (settings.osId.value = element.value || undefined)}
            >
              <option value="" selected={!os}>
                I don't know
              </option>
              {OS_CATALOG.map((entry) => (
                <option key={entry.id} value={entry.id} selected={entry.id === os?.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          {editions.length > 1 && (
            <label class="flex items-center gap-2">
              <span class="text-base-content/70">Edition</span>
              <select
                class="select select-sm w-auto"
                aria-label="Edition"
                onChange$={(_, element) => {
                  const next = selectEdition(versionsFor, element.value || undefined, {
                    track: state.track,
                    risk: state.risk,
                  });
                  state.track = next.track;
                  state.risk = next.risk;
                }}
              >
                {editions.map((edition) => (
                  <option
                    key={edition.label}
                    value={edition.value ?? ""}
                    selected={edition.value === state.track}
                  >
                    {edition.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {versions.length > 1 && (
            <label class="flex items-center gap-2">
              <span class="text-base-content/70">Version</span>
              <select
                class="select select-sm w-auto"
                aria-label="Version"
                onChange$={(_, element) =>
                  (state.risk = (element.value || undefined) as Risk | undefined)
                }
              >
                {versions.map((version) => (
                  <option
                    key={version.label}
                    value={version.value ?? ""}
                    selected={version.value === state.risk}
                  >
                    {version.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!os && (
            <a href="/docs/start/#which-linux-do-i-have" class="link text-base-content/70">
              How do I know which Linux I have?
            </a>
          )}
        </div>

        {wishes.length > 1 && (
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {wishes.map((wish) => {
              // Only the id goes into the handler: the rest of a wish (its
              // icon, a component) can't be carried to the browser.
              const id = wish.id;
              return (
                <button
                  key={wish.id}
                  type="button"
                  class={[WISH, wish.id === current?.id ? WISH_ON : WISH_OFF]}
                  aria-pressed={wish.id === current?.id}
                  onClick$={() => (state.wish = id)}
                >
                  <span class="size-10 rounded-field bg-base-200 grid place-items-center text-primary text-xl mb-1">
                    <wish.Icon aria-hidden="true" />
                  </span>
                  <span class="font-bold leading-snug">{wish.title}</span>
                  <span class="text-xs text-base-content/70 leading-snug">{wish.say}</span>
                </button>
              );
            })}
          </div>
        )}

        <div class="flex-1 min-h-0 overflow-y-auto -m-1 p-1 flex flex-col gap-3 border-t border-dashed border-base-300 pt-4">
          {way ? (
            <>
              <p>
                <span class="font-semibold">Take it from {way.label}.</span>{" "}
                {current?.id === "simple" && recommendation?.reason
                  ? recommendation.reason
                  : way.pros}
              </p>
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
              <InstallSteps
                key={`${current?.id}:${way.id}:${way.pkg.name}`}
                way={way}
                setupToDo={needsSetup(way, settings.installGroups.value, os)}
                compatWarnings={app.compatibilityWarnings}
                mode={current?.id === "terminal" ? "terminal" : "click"}
              />
            </>
          ) : (
            <p class="text-base-content/70">
              No source Tuxery reads provides this one. Check the project's website.
            </p>
          )}
        </div>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span class="flex-1" />
          {totalWays > 1 && (
            <button
              type="button"
              class="link link-primary"
              onClick$={() => {
                state.open = false;
                return onSeeAll$();
              }}
            >
              See all {totalWays} ways to install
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
