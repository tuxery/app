import { component$ } from "@qwik.dev/core";
import { OsLine } from "~/components/os-line/os-line";
import { SearchBox } from "~/components/search-box/search-box";

/**
 * The top of the homepage, kept to a slim band so the featured entry and
 * the charts start right below it: the title, the search (the catalog's
 * size in its placeholder), one sentence saying what Tuxery does, and the
 * OS line.
 */
export const HomeHero = component$<{ total: number }>(({ total }) => (
  <section class="rounded-box bg-base-200/60 border border-base-300 px-4 py-4 sm:px-6">
    <div class="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-6">
      <h1 class="text-2xl font-bold shrink-0">
        Search <span class="text-primary">every</span> Linux app.
      </h1>
      <SearchBox
        class="flex-1"
        label="Search apps and games"
        placeholder={
          total > 0
            ? `Search ${total.toLocaleString()} apps and games…`
            : "Search for an app or game…"
        }
      />
    </div>
    <p class="mt-3 text-sm text-base-content/70">
      Pick an app, and Tuxery shows how to install it on your Linux. The Install button opens your
      software center or the store that provides the app. Tuxery is free, and doesn't sell or
      install anything itself.
    </p>
    <OsLine align="start" />
  </section>
));
