import { component$ } from "@qwik.dev/core";
import { SITE_DESCRIPTOR } from "~/seo";

/**
 * The name with what it stands for under it. "Tuxery" is a made-up word:
 * someone who lands on an app's page from a search engine reads here, next
 * to the logo, what kind of site this is.
 *
 * `descriptorClass`: for a place that can't always fit the second line
 * (the header at `lg`, where the nav links and the search box fill the bar).
 */
export const Wordmark = component$<{ descriptorClass?: string }>(({ descriptorClass }) => (
  <span class="flex flex-col items-start leading-none">
    <span>
      Tux<span class="text-tuxery-gradient">ery</span>
    </span>
    <span
      class={["mt-0.5 text-xs font-normal text-base-content/70 whitespace-nowrap", descriptorClass]}
    >
      {SITE_DESCRIPTOR}
    </span>
  </span>
));
