import { component$ } from "@qwik.dev/core";
import type { DocumentHead } from "@qwik.dev/router";
import { TuxeryLogo } from "~/components/tuxery-logo/tuxery-logo";

export default component$(() => {
  return (
    <div class="flex flex-col gap-10 max-w-2xl">
      <section>
        <figure class="flex flex-col items-center gap-2 mb-6">
          <TuxeryLogo size={96} cutoutColor="var(--color-base-100)" />
          <figcaption class="text-sm text-base-content/70">
            The penguin is Tux, the Linux mascot.
          </figcaption>
        </figure>
        <h1 class="text-3xl font-bold mb-3">About Tuxery</h1>
        <p class="text-lg">
          Tuxery is a free site that lists apps and games for Linux. For each one, it shows the ways
          to install it and sends you to the store that provides it.
        </p>
        <p class="text-base-content/80 mt-3">
          Tuxery wants to list every app and every game that exists for Linux, whatever the
          distribution and wherever it comes from. You won't be able to install all of it on your
          own computer, but you'll know it exists. Later, we'd also like to help users and the
          people who make apps talk to each other, so that asking a project to support your system
          can start a conversation.
        </p>
        <p class="text-base-content/80 mt-3">
          To do that, Tuxery reads the lists of Flathub, the Snap Store, the AppImage community,
          game stores, companies' own repositories and some twenty distributions. It then recognizes
          the same app across all of them and shows it once, on one card, where you'd otherwise see
          it twenty times. Every Install button sends you to the official source. Tuxery doesn't
          sell, install or host anything itself.
        </p>
      </section>

      <section>
        <h2 class="text-lg font-semibold mb-2">Principles</h2>
        <ul class="list-disc list-inside text-base-content/80 flex flex-col gap-1">
          <li>No favorite distribution. Every source is shown side by side.</li>
          <li>
            As complete as possible. We'd rather cover every source of Linux software than pick only
            the popular ones.
          </li>
          <li>
            Nothing is installed through Tuxery. Every button sends you to the source itself
            (Flathub, the Snap Store, the developer's download page...).
          </li>
        </ul>
        <p class="text-base-content/70 mt-3">
          How we treat the data is explained in the{" "}
          <a href="/docs/philosophy/" class="link link-primary">
            data philosophy
          </a>
          , and how dozens of sources become one card per app in{" "}
          <a href="/docs/merging/" class="link link-primary">
            how sources are merged
          </a>
          .
        </p>
      </section>

      <section>
        <h2 class="text-lg font-semibold mb-2">Where to go next</h2>
        <ul class="list-disc list-inside text-base-content/80 flex flex-col gap-1">
          <li>
            New to Linux?{" "}
            <a href="/docs/start/" class="link link-primary">
              Start here
            </a>
            , then see{" "}
            <a href="/docs/install/" class="link link-primary">
              how to install an app
            </a>
            ,{" "}
            <a href="/docs/formats/" class="link link-primary">
              which format to choose
            </a>{" "}
            and the{" "}
            <a href="/docs/glossary/" class="link link-primary">
              glossary
            </a>
            .
          </li>
          <li>
            Where the project stands:{" "}
            <a href="/docs/status/" class="link link-primary">
              status
            </a>
            ,{" "}
            <a href="/docs/roadmap/" class="link link-primary">
              roadmap
            </a>{" "}
            and{" "}
            <a href="/docs/changelog/" class="link link-primary">
              what's new
            </a>
            .
          </li>
          <li>
            Something missing or wrong? See the{" "}
            <a href="/docs/faq/" class="link link-primary">
              FAQ
            </a>{" "}
            and{" "}
            <a href="/docs/contribute/" class="link link-primary">
              how to contribute
            </a>
            .
          </li>
        </ul>
      </section>

      <section>
        <p class="text-base-content/70">
          Tuxery is open source, under the{" "}
          <a href="/docs/license/" class="link link-primary">
            AGPL-3.0-or-later
          </a>{" "}
          license.
        </p>
      </section>
    </div>
  );
});

export const head: DocumentHead = {
  title: "About — Tuxery",
  meta: [
    {
      name: "description",
      content: "What Tuxery is, how it works and the principles behind it.",
    },
  ],
};
