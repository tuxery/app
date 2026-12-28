// A combobox's popup is a listbox of options (WAI-ARIA): the native
// <datalist>/<option> can't show an icon or link to a page.
/* eslint-disable jsx-a11y/prefer-tag-over-role */
import {
  $,
  component$,
  noSerialize,
  sync$,
  useId,
  useSignal,
  type NoSerialize,
} from "@qwik.dev/core";
import { useNavigate } from "@qwik.dev/router";
import { LuPackage, LuSearch } from "@qwikest/icons/lucide";
import { httpUrl } from "~/safe-url";
import { SEARCH_MIN_WORD_LENGTH } from "~/search-fts";
import {
  parseSuggestEntries,
  suggestApps,
  SUGGEST_MIN_LENGTH,
  type SuggestEntry,
} from "~/search-suggest";

/** What one suggestion shows: plain data, so it can sit in a signal. */
interface Suggestion {
  id: string;
  name: string;
  label?: string;
  icon?: string;
}

const MAX_SUGGESTIONS = 6;

/** A name cut around the part that was typed, to print that part in bold; the whole name as `before` when it isn't there as typed (a suggestion found despite a typo). */
export function splitAtTyped(
  name: string,
  typed: string,
): { before: string; match: string; after: string } {
  const needle = typed.trim().toLowerCase();
  const index = needle ? name.toLowerCase().indexOf(needle) : -1;
  if (index < 0) return { before: name, match: "", after: "" };
  return {
    before: name.slice(0, index),
    match: name.slice(index, index + needle.length),
    after: name.slice(index + needle.length),
  };
}

/**
 * A search box that suggests apps as you type: the icon, name and category
 * of the best-known apps matching what is typed so far, then a line to
 * search everything. Picking an app opens its page; Enter alone posts the
 * form to /browse, as before.
 *
 * The names come from `/api/search-suggest/`, fetched once, the first time
 * the box is used, and filtered here (`~/search-suggest`): typing costs no
 * request. Without them (no JavaScript yet, the list not published, the
 * request failed) this is the plain form it replaces, posting to /browse.
 */
export const SearchBox = component$<{
  /** Read to screen readers, and what tests find the box by. */
  label: string;
  placeholder: string;
  /** The header's smaller box. */
  small?: boolean;
  class?: string;
}>(({ label, placeholder, small, class: className }) => {
  const navigate = useNavigate();
  const listId = `search-suggest-${useId()}`;
  const typed = useSignal("");
  const open = useSignal(false);
  /** The suggestion the arrow keys are on; -1 for none (Enter then searches). */
  const active = useSignal(-1);
  const suggestions = useSignal<Suggestion[]>([]);
  const entries = useSignal<NoSerialize<SuggestEntry[]>>();

  const refresh = $(async (value: string) => {
    typed.value = value;
    active.value = -1;
    if (value.trim().length < SUGGEST_MIN_LENGTH) {
      open.value = false;
      suggestions.value = [];
      return;
    }
    if (!entries.value) {
      try {
        const response = await fetch("/api/search-suggest/");
        entries.value = noSerialize(response.ok ? parseSuggestEntries(await response.text()) : []);
      } catch {
        // Offline, or the request was cut: no suggestions, the form still searches.
        entries.value = noSerialize([]);
      }
    }
    // What was typed meanwhile wins: a slow first fetch must not bring back older suggestions.
    if (typed.value !== value) return;
    suggestions.value = suggestApps(value, entries.value ?? [], MAX_SUGGESTIONS).map(
      ({ id, name, label: where, icon }) => ({ id, name, label: where, icon: httpUrl(icon) }),
    );
    open.value = suggestions.value.length > 0;
  });

  /** Opens the app the arrow keys are on. */
  const openPicked = $(() => {
    const picked = suggestions.value[active.value];
    open.value = false;
    if (picked) return navigate(`/app/${encodeURIComponent(picked.id)}/`);
  });

  return (
    <form
      action="/browse"
      method="get"
      // Enter posts the form, as it always did, unless the arrow keys are on
      // a suggestion: then it opens that app instead.
      data-picked={active.value >= 0 ? "" : undefined}
      onSubmit$={[
        sync$((event: SubmitEvent) => {
          if ((event.target as HTMLFormElement).hasAttribute("data-picked")) event.preventDefault();
        }),
        $(() => {
          if (active.value >= 0) return openPicked();
        }),
      ]}
      onFocusOut$={(event, form) => {
        // Not when focus only moved to a suggestion.
        if (!form.contains(event.relatedTarget as Node | null)) open.value = false;
      }}
      class={["relative", className]}
    >
      <label class={["input w-full flex items-center gap-2", small && "input-sm"]}>
        <LuSearch class="text-base-content/70" aria-hidden="true" />
        <input
          type="search"
          name="q"
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={open.value}
          aria-controls={listId}
          aria-activedescendant={active.value >= 0 ? `${listId}-${active.value}` : undefined}
          autocomplete="off"
          minLength={SEARCH_MIN_WORD_LENGTH}
          placeholder={placeholder}
          class="grow"
          onInput$={(_, input) => refresh(input.value)}
          onFocus$={(_, input) => {
            if (suggestions.value.length > 0 && input.value === typed.value) open.value = true;
          }}
          onKeyDown$={[
            // The arrows move through the suggestions, not the caret.
            sync$((event: KeyboardEvent) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") event.preventDefault();
            }),
            $((event: KeyboardEvent) => {
              const count = suggestions.value.length;
              if (event.key === "Escape") {
                open.value = false;
                active.value = -1;
              } else if (count > 0 && event.key === "ArrowDown") {
                open.value = true;
                active.value = active.value + 1 >= count ? -1 : active.value + 1;
              } else if (count > 0 && event.key === "ArrowUp") {
                open.value = true;
                active.value = active.value < 0 ? count - 1 : active.value - 1;
              }
            }),
          ]}
        />
      </label>
      <div
        id={listId}
        role="listbox"
        aria-label="Suggested apps"
        hidden={!open.value}
        class={[
          "absolute top-full mt-2 z-50 bg-base-100 text-base-content text-left",
          "border border-base-content/15 rounded-box shadow-xl overflow-hidden",
          small ? "left-1/2 -translate-x-1/2 w-80 max-w-[90vw]" : "inset-x-0",
        ]}
      >
        {suggestions.value.map((app, index) => {
          const name = splitAtTyped(app.name, typed.value);
          return (
            <a
              key={app.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active.value}
              href={`/app/${encodeURIComponent(app.id)}/`}
              class={[
                "flex items-center gap-3 px-3.5 py-2 hover:bg-base-200",
                index === active.value && "bg-base-200",
              ]}
            >
              <span class="w-8 h-8 shrink-0 rounded-field bg-base-200 flex items-center justify-center overflow-hidden">
                {app.icon ? (
                  <img
                    src={app.icon}
                    alt=""
                    width={32}
                    height={32}
                    loading="lazy"
                    decoding="async"
                    class="w-full h-full object-contain"
                  />
                ) : (
                  <LuPackage class="text-base-content/70" aria-hidden="true" />
                )}
              </span>
              <span class="flex flex-col min-w-0">
                <span class="truncate">
                  {name.before}
                  <strong>{name.match}</strong>
                  {name.after}
                </span>
                {app.label && (
                  <span class="text-xs text-base-content/70 truncate">{app.label}</span>
                )}
              </span>
            </a>
          );
        })}
        <button
          type="submit"
          class="w-full flex items-center gap-3 px-3.5 py-2.5 border-t border-base-content/15 text-base-content/70 hover:bg-base-200 cursor-pointer text-left"
        >
          <LuSearch class="shrink-0" aria-hidden="true" />
          <span class="truncate">Search for “{typed.value.trim()}” in all apps</span>
        </button>
      </div>
    </form>
  );
});
