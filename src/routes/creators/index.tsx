import { component$ } from "@qwik.dev/core";
import type { DocumentHead } from "@qwik.dev/router";
import { LuMegaphone } from "@qwikest/icons/lucide";

export default component$(() => {
  return (
    <div class="flex flex-col gap-8 max-w-2xl">
      <div>
        <LuMegaphone class="text-3xl text-primary mb-2" />
        <h1 class="text-3xl font-bold mb-2">Sharing your picks</h1>
        <p class="text-base-content/70">
          A way to share a page of your favorite apps is planned, but not built yet. It's on the{" "}
          <a
            href="https://github.com/orgs/tuxery/projects/1"
            class="link link-primary"
            target="_blank"
            rel="noopener"
          >
            Tuxery roadmap
          </a>
          .{" "}
          <a href="/creators/baxyz/" class="link link-primary">
            baxyz's page
          </a>{" "}
          shows what one looks like today (it's written by hand for now).
        </p>
      </div>

      <p class="text-base-content/70">
        Help is welcome. See{" "}
        <a href="/docs/contribute/" class="link link-primary">
          How to contribute
        </a>
        .
      </p>
    </div>
  );
});

export const head: DocumentHead = {
  title: "Sharing your picks — Tuxery",
  meta: [
    {
      name: "description",
      content:
        "Pages where creators share their favorite Linux apps are planned. Here's how to help build them.",
    },
  ],
};
