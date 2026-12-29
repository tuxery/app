import { component$ } from "@qwik.dev/core";
import { LuGlobe } from "@qwikest/icons/lucide";

/**
 * The main button of a page with nothing to install (`opensOnWebsite`): it
 * opens the publisher's own site. Shaped like `InstallButtons`' main button,
 * so the page keeps one look whatever it offers.
 */
export const OpenWebsite = component$<{ href: string; cine?: boolean; compact?: boolean }>(
  ({ href, cine, compact }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      class={[
        "btn gap-2",
        compact ? "btn-sm min-w-[120px]" : "btn-lg w-full sm:w-auto sm:min-w-44",
        cine ? "border-0 bg-[#f3f6f9] text-[#10141c] hover:bg-white" : "btn-primary",
      ]}
    >
      <LuGlobe aria-hidden="true" />
      Open
    </a>
  ),
);
