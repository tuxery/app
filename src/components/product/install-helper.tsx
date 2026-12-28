import { component$, isBrowser, Slot, useSignal, useTask$, type QRL } from "@qwik.dev/core";
import {
  LuExternalLink,
  LuMonitor,
  LuMousePointerClick,
  LuPackage,
  LuWallet,
  LuX,
} from "@qwikest/icons/lucide";
import type { CatalogApp, Risk } from "~/catalog-types";
import { PackageChecks } from "~/components/package-checks/package-checks";
import { sourceCostNote, type CostNote } from "~/cost-notes";
import {
  installWays,
  mainAction,
  needsSetup,
  recommendationFor,
  waysForSystem,
} from "~/install-ways";
import { findOsEntry, OS_CATALOG } from "~/os-catalog";
import {
  editionsOf,
  packagesOf,
  selectionLabel,
  versionDescription,
  versionsByEdition,
  type BuildSelection,
} from "~/product-builds";
import { useSettings } from "~/settings";
import { CommandLine, DeepLinkButton, SetupBlock } from "./install-steps";

/** How the visitor wants to install: with a click where one can, or with a line to paste. */
export type Wish = "simple" | "terminal";

/** The helper's state, owned by the page so its buttons can open it on a given answer. */
export interface HelperState {
  open: boolean;
  wish: Wish;
  /** The edition and version it answers for: the page's own until the visitor picks another. */
  track: string | undefined;
  risk: Risk | undefined;
  /** Shows what to do when the button opened nothing. */
  stuck: boolean;
}

type RowId = "os" | "which" | "how";

/** One answer of the helper: what it is about, what was picked, and a button that opens its choices. */
const HelperRow = component$<{
  label: string;
  value: string;
  open: boolean;
  onToggle$: QRL<() => void>;
}>(({ label, value, open, onToggle$ }) => (
  <div
    class={[
      "rounded-2xl border-[1.5px]",
      open ? "bg-base-100 border-primary shadow-md" : "bg-base-200 border-transparent",
    ]}
  >
    <div class="flex items-center gap-3 px-3 py-2.5">
      <span class="size-10 shrink-0 rounded-xl bg-primary/15 text-primary text-xl grid place-items-center">
        <Slot name="icon" />
      </span>
      <span class="flex-1 min-w-0 flex flex-col leading-snug">
        <span class="text-xs text-base-content/70">{label}</span>
        <span class="font-bold">{value}</span>
      </span>
      <button
        type="button"
        class={["btn btn-sm rounded-full", open ? "btn-primary" : "bg-base-100 text-primary"]}
        aria-expanded={open}
        aria-label={`${open ? "Done" : "Change"}: ${label}`}
        onClick$={onToggle$}
      >
        {open ? "Done" : "Change"}
      </button>
    </div>
    {open && (
      <div class="px-3 pb-3">
        <Slot />
      </div>
    )}
  </div>
));

const OPTIONS = "grid gap-1.5 sm:grid-cols-2";

/** One choice of a row: a radio button with a word and, when it helps, a sentence. */
const HelperOption = component$<{
  group: string;
  title: string;
  detail?: string;
  checked: boolean;
  onPick$: QRL<() => void>;
}>(({ group, title, detail, checked, onPick$ }) => (
  <label
    class={[
      "flex items-center gap-2.5 rounded-xl border px-3 py-2 min-h-12 cursor-pointer",
      checked ? "border-primary bg-primary/10" : "border-base-300 hover:border-base-content/40",
    ]}
  >
    <input
      type="radio"
      class="radio radio-sm radio-primary"
      name={group}
      checked={checked}
      onChange$={onPick$}
    />
    <span class="flex flex-col leading-snug min-w-0">
      <span class="font-semibold text-sm">{title}</span>
      {detail && <span class="text-xs text-base-content/70">{detail}</span>}
    </span>
  </label>
));

/**
 * "Help me choose": everything is already picked (the visitor's system,
 * the regular edition, a click rather than a command), one row each, and
 * one button installs. A row opens to change its answer. Nothing has to
 * be understood first: the one-time setup of a source only shows behind
 * "Nothing happened?". The pop-up keeps one size whatever is open.
 */
export const InstallHelper = component$<{
  app: Pick<
    CatalogApp,
    "id" | "name" | "iconUrl" | "homepage" | "packages" | "compatibilityWarnings"
  >;
  costs: CostNote[];
  state: HelperState;
  totalWays: number;
  onSeeAll$: () => void;
}>(({ app, costs, state, totalWays, onSeeAll$ }) => {
  const settings = useSettings();
  const dialog = useSignal<HTMLDialogElement>();
  const row = useSignal<RowId>();

  useTask$(({ track }) => {
    const open = track(() => state.open);
    if (!isBrowser) return;
    if (open && !dialog.value?.open) dialog.value?.showModal();
    if (!open && dialog.value?.open) dialog.value.close();
  });

  const os = findOsEntry(settings.osId.value);
  const selection: BuildSelection = { track: state.track, risk: state.risk };
  const versionsFor = versionsByEdition(app.packages);
  const builds = editionsOf(app.packages).flatMap((edition) =>
    (versionsFor[edition.value ?? ""] ?? []).map((version) => ({
      track: edition.value,
      risk: version.value,
    })),
  );
  const ways = installWays(packagesOf(app.packages, selection), app.homepage);
  const forSystem = waysForSystem(ways, settings.installGroups.value, os);
  const listed = forSystem.here.length > 0 ? forSystem.here : forSystem.elsewhere;
  const best = forSystem.best ?? listed[0];
  const recommendation = forSystem.best
    ? recommendationFor(forSystem.here, os, app.packages)
    : undefined;
  // A click where one can start it, even from another place than the one
  // put forward: someone who asked for help shouldn't land on a command.
  const byClick = (best ? [best, ...listed] : listed).find(
    (entry) => mainAction(entry).kind !== "steps",
  );
  const byCommand = best?.command ? best : listed.find((entry) => entry.command);
  const terminal = byCommand !== undefined && (state.wish === "terminal" || !byClick);
  const way = terminal ? byCommand : (byClick ?? best);
  const action = way && !terminal ? mainAction(way) : undefined;
  const setupToDo = way ? needsSetup(way, settings.installGroups.value, os) : false;
  const warning = app.compatibilityWarnings?.find((entry) => entry.source === way?.id);
  const sourceCost = way ? sourceCostNote(way.id) : undefined;
  const version = way?.pkg.version && way.pkg.version !== "unknown" ? way.pkg.version : undefined;

  return (
    <dialog
      ref={dialog}
      class="modal modal-bottom sm:modal-middle"
      aria-label={`Help me choose how to install ${app.name}`}
      onClose$={() => {
        state.open = false;
        state.stuck = false;
        row.value = undefined;
      }}
    >
      {/* One height whatever is open: a box that grew and shrank moved the
          buttons under the pointer. The rows scroll inside when they are
          longer. */}
      <div class="modal-box p-0 sm:max-w-xl flex flex-col h-[85dvh] sm:h-[min(40rem,85dvh)] max-h-none overflow-hidden">
        <div class="flex items-center gap-3.5 p-5 pb-4">
          {app.iconUrl && (
            <img
              src={app.iconUrl}
              alt=""
              width={48}
              height={48}
              class="size-12 shrink-0 object-contain"
            />
          )}
          <div class="flex-1 min-w-0">
            <h2 class="text-xl font-extrabold leading-tight">Install {app.name}</h2>
            <p class="text-sm text-base-content/70">
              We picked what suits most people. Change anything you like.
            </p>
          </div>
          <form method="dialog" class="self-start">
            <button
              type="submit"
              class="btn btn-circle btn-sm btn-ghost bg-base-200"
              aria-label="Close"
            >
              <LuX aria-hidden="true" />
            </button>
          </form>
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto px-5 pb-4 flex flex-col gap-2">
          <HelperRow
            label="Your computer"
            value={os ? os.label : "I don't know which Linux I have"}
            open={row.value === "os"}
            onToggle$={() => (row.value = row.value === "os" ? undefined : "os")}
          >
            <LuMonitor q:slot="icon" aria-hidden="true" />
            <div class={OPTIONS} role="radiogroup" aria-label="Your computer">
              <HelperOption
                group="helper-os"
                title="I don't know"
                detail="We pick what works on any Linux"
                checked={!os}
                onPick$={() => (settings.osId.value = undefined)}
              />
              {OS_CATALOG.map((entry) => {
                const id = entry.id;
                return (
                  <HelperOption
                    key={id}
                    group="helper-os"
                    title={entry.label}
                    checked={id === os?.id}
                    onPick$={() => (settings.osId.value = id)}
                  />
                );
              })}
            </div>
            <a href="/docs/start/#which-linux-do-i-have" class="link text-sm inline-block mt-2">
              How do I know which Linux I have?
            </a>
          </HelperRow>

          {builds.length > 1 && (
            <HelperRow
              label="Which one"
              value={
                !state.track && !state.risk
                  ? `${selectionLabel(selection)}, the one most people use`
                  : selectionLabel(selection)
              }
              open={row.value === "which"}
              onToggle$={() => (row.value = row.value === "which" ? undefined : "which")}
            >
              <LuPackage q:slot="icon" aria-hidden="true" />
              <div class={OPTIONS} role="radiogroup" aria-label="Which one">
                {builds.map((build) => {
                  const { track, risk } = build;
                  return (
                    <HelperOption
                      key={`${track ?? ""}/${risk ?? ""}`}
                      group="helper-which"
                      title={selectionLabel(build)}
                      detail={
                        risk
                          ? versionDescription(risk)
                          : track
                            ? undefined
                            : "The one most people use"
                      }
                      checked={track === state.track && risk === state.risk}
                      onPick$={() => {
                        state.track = track;
                        state.risk = risk;
                      }}
                    />
                  );
                })}
              </div>
            </HelperRow>
          )}

          {byClick && byCommand && (
            <HelperRow
              label="How"
              value={
                terminal
                  ? "With a line to paste"
                  : mainAction(byClick).kind === "install"
                    ? "With a click, in my app store"
                    : "With a click, on the web"
              }
              open={row.value === "how"}
              onToggle$={() => (row.value = row.value === "how" ? undefined : "how")}
            >
              <LuMousePointerClick q:slot="icon" aria-hidden="true" />
              <div class={OPTIONS} role="radiogroup" aria-label="How">
                <HelperOption
                  group="helper-how"
                  title="With a click"
                  detail={
                    mainAction(byClick).kind === "install"
                      ? "In the app store of my computer"
                      : "On a web page"
                  }
                  checked={!terminal}
                  onPick$={() => (state.wish = "simple")}
                />
                <HelperOption
                  group="helper-how"
                  title="With a line to paste"
                  detail="In the app called Terminal"
                  checked={terminal}
                  onPick$={() => (state.wish = "terminal")}
                />
              </div>
            </HelperRow>
          )}

          {way ? (
            <div class="flex flex-col gap-2 px-1 pt-2">
              <p class="text-sm text-base-content/80">
                <span class="font-semibold text-base-content">From {way.label}.</span>{" "}
                {!terminal && recommendation?.reason ? recommendation.reason : way.pros}
              </p>
              {warning && (
                <div
                  class={[
                    "text-sm rounded-field p-3 flex flex-col gap-1",
                    warning.severity === "warning"
                      ? "bg-warning/15 text-warning-content"
                      : "bg-info/15 text-info-content",
                  ]}
                >
                  <p>{warning.issue}</p>
                  {warning.fix && <code class="font-mono text-xs break-all">{warning.fix}</code>}
                </div>
              )}
              {/* Before the button: an issue should be read before anything is installed. */}
              <PackageChecks checks={way.pkg.checks} version={version} />
              {sourceCost && (
                <p class="flex items-start gap-1.5 text-sm text-base-content/70">
                  <LuWallet class="text-base shrink-0 mt-0.5" aria-hidden="true" />
                  {sourceCost}
                </p>
              )}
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
              {/* A command fails without its setup, so that one is said up
                  front. A click is tried first: its setup waits behind
                  "Nothing happened?". */}
              {terminal && setupToDo && <SetupBlock way={way} title="Before the first time" />}
              {!terminal && state.stuck && (
                <div class="flex flex-col gap-2">
                  {setupToDo && way.setup ? (
                    <SetupBlock way={way} title={`Your computer may not know ${way.label} yet`} />
                  ) : (
                    <p class="text-sm">Not every computer knows how to open this kind of link.</p>
                  )}
                  <p class="text-sm">
                    {byCommand && (
                      <>
                        You can also{" "}
                        <button
                          type="button"
                          class="link link-primary"
                          onClick$={() => {
                            state.wish = "terminal";
                            state.stuck = false;
                          }}
                        >
                          use a line to paste
                        </button>{" "}
                        instead.{" "}
                      </>
                    )}
                    <a href="/docs/install/#nothing-happened" class="link">
                      More help
                    </a>
                  </p>
                </div>
              )}
              {way.attribution && <p class="text-xs text-base-content/70">{way.attribution}</p>}
            </div>
          ) : (
            <p class="text-base-content/70 px-1 pt-2">
              No source Tuxery reads provides this one. Check the project's website.
            </p>
          )}
        </div>

        <div class="border-t border-base-300 bg-primary/10 px-5 pt-4 pb-3 flex flex-col gap-2">
          {way && terminal && way.command && (
            <>
              <CommandLine command={way.command} />
              <p class="text-sm text-center text-base-content/70">
                Paste it in the app called Terminal, then press Enter.{" "}
                <a href="/docs/install/#using-a-terminal" class="link">
                  New to the terminal?
                </a>
              </p>
            </>
          )}
          {way && action?.kind === "install" && (
            <>
              <DeepLinkButton
                key={action.url}
                url={action.url}
                needsFrame={action.needsFrame}
                class="btn btn-primary btn-lg w-full"
                label={`Install ${app.name}`}
              />
              <p class="text-sm text-center text-base-content/70">
                Your app store opens on {app.name}'s page. Press Install there.
              </p>
            </>
          )}
          {way && action?.kind === "page" && (
            <a
              href={action.url}
              class="btn btn-primary btn-lg w-full gap-2"
              target="_blank"
              rel="noopener"
            >
              {action.label}
              <LuExternalLink aria-hidden="true" />
            </a>
          )}
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm min-h-8">
            {way && action?.kind === "install" && (
              <button
                type="button"
                class="link link-primary"
                aria-expanded={state.stuck}
                onClick$={() => (state.stuck = !state.stuck)}
              >
                Nothing happened?
              </button>
            )}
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
      </div>
      <form method="dialog" class="modal-backdrop">
        <button type="submit" aria-label="Close">
          close
        </button>
      </form>
    </dialog>
  );
});
