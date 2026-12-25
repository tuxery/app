import { $, component$, useSignal } from "@qwik.dev/core";
import {
  LuCheck,
  LuCompass,
  LuCopy,
  LuDownload,
  LuExternalLink,
  LuListOrdered,
} from "@qwikest/icons/lucide";
import { openDeepLinkInFrame } from "~/deep-link";
import type { MainAction } from "~/install-ways";
import type { BuildSelection } from "~/product-builds";
import type { AssistantState } from "./install-assistant";

/**
 * The page's install buttons. One leads: it starts the install when a
 * click can ("Install"), opens the page where the app is downloaded or
 * bought, or else opens the instructions ("How to install"). "Help me
 * choose" opens the assistant from its first question and only shows when
 * there is something to choose. "Copy command" is the shortcut for people
 * who'd rather use a terminal, next to a real Install button only: the
 * instructions already carry the command.
 *
 * `compact`: the one main button alone, for the bar that follows the scroll.
 */
export const InstallButtons = component$<{
  action: MainAction | undefined;
  command: string | undefined;
  canChoose: boolean;
  /**
   * The name of the main button's source when it may need a one-time setup
   * ("Flathub"): a line under the buttons says so and leads to the steps.
   */
  setupHint?: string;
  /** The line under the buttons: where the main one gets the app from, and why that one. */
  under?: string;
  /** On a game's dark header: light buttons whatever the theme. */
  cine?: boolean;
  compact?: boolean;
  /** The system isn't chosen: the assistant starts by asking. */
  askOs: boolean;
  pageSelection: BuildSelection;
  assistant: AssistantState;
}>(
  ({
    action,
    command,
    canChoose,
    setupHint,
    under,
    cine,
    compact,
    askOs,
    pageSelection,
    assistant,
  }) => {
    const copied = useSignal(false);
    const nothingOpened = useSignal(false);

    const open = $((step: AssistantState["step"]) => {
      assistant.track = pageSelection.track;
      assistant.risk = pageSelection.risk;
      assistant.wayId = undefined;
      assistant.askOs = step === "first" && askOs;
      assistant.step = step;
      assistant.open = true;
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
    const quiet = cine ? "text-[#f3f6f9] hover:bg-white/10" : "btn-primary";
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
        <button type="button" class={main} onClick$={() => open("install")}>
          <LuListOrdered aria-hidden="true" />
          {action.label}
        </button>
      );
    if (compact) return mainButton;

    const showCopy = action.kind === "install" && command !== undefined;
    return (
      <div class="flex flex-col gap-2 items-start">
        <div class="flex flex-wrap items-center gap-2.5 w-full">
          {mainButton}
          {canChoose && (
            <button
              type="button"
              class={[
                "btn btn-outline gap-2 flex-1 sm:flex-none",
                quiet,
                cine && "border-[#f3f6f9]/60",
              ]}
              onClick$={() => open("first")}
            >
              <LuCompass aria-hidden="true" />
              Help me choose
            </button>
          )}
          {showCopy && (
            <button
              type="button"
              class={[
                "btn btn-ghost border-transparent gap-2 underline underline-offset-4 flex-1 sm:flex-none",
                quiet,
              ]}
              title={command}
              onClick$={async () => {
                await navigator.clipboard.writeText(command);
                copied.value = true;
              }}
            >
              {copied.value ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
              {copied.value ? "Copied" : "Copy command"}
            </button>
          )}
        </div>
        {copied.value && showCopy && (
          <output class="block text-sm">
            Copied: <code class="font-mono font-bold break-all">{command}</code> Paste it in a
            terminal, then press Enter.
          </output>
        )}
        {under && <p class={["text-sm opacity-80", cine && "text-[#d7dfe8]"]}>{under}</p>}
        {setupHint && (
          <p class="text-sm">
            First time using {setupHint}? It needs a short setup, once.{" "}
            <button type="button" class="link" onClick$={() => open("install")}>
              See what to do
            </button>
          </p>
        )}
        {nothingOpened.value && (
          <output class="block text-sm">
            Nothing opened?{" "}
            <button type="button" class="link" onClick$={() => open("install")}>
              See the other ways to do it
            </button>
          </output>
        )}
      </div>
    );
  },
);
