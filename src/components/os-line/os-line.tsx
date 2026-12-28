import { component$, useSignal } from "@qwik.dev/core";
import { LuCheck } from "@qwikest/icons/lucide";
import { LogoChip } from "~/components/logo/logo";
import { OS_LOGOS } from "~/data/logos";
import { findOsEntry } from "~/os-catalog";
import { useSettings } from "~/settings";

/** The systems offered in one click; the others are behind "Other…" (the settings' full grid). */
export const QUICK_OS_IDS = ["ubuntu", "fedora", "linux-mint", "debian", "arch"] as const;

/**
 * The OS line under the homepage's search: every card's source icons
 * depend on the visitor's system, so it's asked for right where they
 * start. With none picked yet, one button per common system and "Other…";
 * once picked, a single "Install options for <OS> · Change" line.
 * "Change" offers the systems again without forgetting the one picked: it
 * stays marked among them (added in front when it isn't one of the common
 * ones), so the line says the same as the header and as the next page
 * load. The choice is the same `osId` setting as the header's "Choose your
 * system", kept in the browser, so the edge-cached page stays the same for
 * everyone: the line is empty, at its own height, until the saved settings
 * are read.
 */
export const OsLine = component$<{ align?: "center" | "start" }>(({ align = "center" }) => {
  const settings = useSettings();
  const changing = useSignal(false);
  const os = findOsEntry(settings.osId.value);
  const quickIds: readonly string[] = QUICK_OS_IDS;
  const offered = os && !quickIds.includes(os.id) ? [os.id, ...quickIds] : quickIds;
  return (
    <div
      class={[
        "min-h-8 mt-3 flex flex-wrap items-center gap-2 text-sm",
        align === "center" ? "justify-center" : "justify-start",
      ]}
    >
      {!settings.hydrated.value ? null : os && !changing.value ? (
        <>
          <LuCheck class="text-success" aria-hidden="true" />
          <span>Install options for</span>
          <span class="inline-flex items-center gap-1.5 font-semibold">
            <LogoChip slug={OS_LOGOS[os.id]} size="sm" />
            {os.label}
          </span>
          <button type="button" class="link link-primary" onClick$={() => (changing.value = true)}>
            Change
          </button>
        </>
      ) : (
        <>
          <span class="text-base-content/70">Your system:</span>
          {offered.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={os?.id === id}
              class={[
                "btn btn-xs h-7 rounded-full font-normal gap-1.5 pl-0.5",
                os?.id === id && "btn-primary",
              ]}
              onClick$={() => {
                settings.osId.value = id;
                changing.value = false;
              }}
            >
              <LogoChip slug={OS_LOGOS[id]} size="sm" />
              {findOsEntry(id)?.label}
            </button>
          ))}
          <a href="/settings/?tab=os" class="btn btn-ghost btn-xs h-7 rounded-full font-normal">
            Other…
          </a>
          <a href="/docs/start/#which-linux-do-i-have" class="link link-hover text-base-content/70">
            Not sure which one you have?
          </a>
        </>
      )}
    </div>
  );
});
