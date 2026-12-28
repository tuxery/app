import { $, component$, useSignal } from "@qwik.dev/core";
import { LuCompass, LuDownload, LuExternalLink, LuListOrdered } from "@qwikest/icons/lucide";
import { openDeepLinkInFrame } from "~/deep-link";
import type { MainAction } from "~/install-ways";
import type { BuildSelection } from "~/product-builds";
import type { HelperState, Wish } from "./install-helper";

/**
 * The page's install buttons. One leads: it starts the install when a
 * click can ("Install"), opens the page where the app is downloaded or
 * bought, or else opens the instructions ("How to install"). "Help me
 * choose" opens the helper and only shows when there is something to
 * choose. No terminal command here: the people this page is for don't
 * know what to do with one, and the helper has it for the others.
 *
 * `compact`: the one main button alone, for the bar that follows the scroll.
 */
export const InstallButtons = component$<{
  action: MainAction | undefined;
  canChoose: boolean;
  /**
   * The name of the main button's source when it may need a one-time setup
   * ("Flathub"): a line under the buttons says so and leads to the steps.
   */
  setupHint?: string;
  /** The line under the buttons: who makes the app and where the main button gets it from. */
  under?: string;
  /** On a game's dark header: light buttons whatever the theme. */
  cine?: boolean;
  compact?: boolean;
  /** The edition and version the page's buttons act on: the helper starts from it. */
  selection: BuildSelection;
  helper: HelperState;
}>(({ action, canChoose, setupHint, under, cine, compact, selection, helper }) => {
  const nothingOpened = useSignal(false);

  const open = $((wish: Wish, stuck = false) => {
    helper.track = selection.track;
    helper.risk = selection.risk;
    helper.wish = wish;
    helper.stuck = stuck;
    helper.open = true;
  });

  if (!action) {
    return (
      <span class={["btn btn-disabled", compact ? "btn-sm" : "btn-lg"]} aria-disabled="true">
        No install options yet
      </span>
    );
  }

  const main = [
    "btn gap-2",
    compact ? "btn-sm min-w-[120px]" : "btn-lg w-full sm:w-auto sm:min-w-44",
    cine ? "border-0 bg-[#f3f6f9] text-[#10141c] hover:bg-white" : "btn-primary",
  ];
  const mainButton =
    action.kind === "install" ? (
      action.needsFrame ? (
        <button
          type="button"
          class={main}
          onClick$={async () => {
            nothingOpened.value = false;
            nothingOpened.value = !(await openDeepLinkInFrame(action.url));
          }}
        >
          <LuDownload aria-hidden="true" />
          {action.label}
        </button>
      ) : (
        <a href={action.url} class={main}>
          <LuDownload aria-hidden="true" />
          {action.label}
        </a>
      )
    ) : action.kind === "page" ? (
      <a href={action.url} class={main} target="_blank" rel="noopener">
        <LuExternalLink aria-hidden="true" />
        {action.label}
      </a>
    ) : (
      <button type="button" class={main} onClick$={() => open("terminal")}>
        <LuListOrdered aria-hidden="true" />
        {action.label}
      </button>
    );
  if (compact) return mainButton;

  return (
    <div class="flex flex-col gap-2 items-start">
      <div class="flex flex-wrap items-center gap-2.5 w-full">
        {mainButton}
        {canChoose && (
          <button
            type="button"
            class={[
              "btn btn-lg btn-outline gap-2 w-full sm:w-auto font-semibold",
              cine
                ? "text-[#f3f6f9] border-[#f3f6f9]/60 hover:bg-white/10"
                : "btn-primary bg-base-100/50 hover:bg-primary hover:text-primary-content",
            ]}
            onClick$={() => open("simple")}
          >
            <LuCompass aria-hidden="true" />
            Help me choose
          </button>
        )}
      </div>
      {under && <p class={["text-sm opacity-80", cine && "text-[#d7dfe8]"]}>{under}</p>}
      {setupHint && (
        <p class="text-sm">
          First time using {setupHint}? It needs a short setup, once.{" "}
          <button type="button" class="link" onClick$={() => open("simple", true)}>
            See what to do
          </button>
        </p>
      )}
      {nothingOpened.value && (
        <output class="block text-sm">
          Nothing opened?{" "}
          <button type="button" class="link" onClick$={() => open("terminal")}>
            See another way to do it
          </button>
        </output>
      )}
    </div>
  );
});
