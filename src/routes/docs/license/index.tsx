import { component$ } from "@qwik.dev/core";
import type { DocumentHead } from "@qwik.dev/router";

export default component$(() => {
  return (
    <div class="flex flex-col gap-10 max-w-2xl">
      <section>
        <h1 class="text-3xl font-bold mb-3">License</h1>
        <p class="text-base-content/80">
          Tuxery is licensed under the{" "}
          <a
            href="https://www.gnu.org/licenses/agpl-3.0.html"
            class="link link-primary"
            target="_blank"
            rel="noopener"
          >
            GNU Affero General Public License v3.0 or later
          </a>{" "}
          (AGPL-3.0-or-later), a strong copyleft license: anyone may use, change and share the code,
          as long as changed versions stay under the same license with their source available. The
          plain GPL only asks for the source when a copy of the program is handed over, so someone
          could change GPL code and run it as a web service without sharing anything. The AGPL
          covers that case too.
        </p>
      </section>

      <section>
        <h2 class="text-lg font-semibold mb-3">What it means for you</h2>
        <div class="flex flex-col gap-4">
          <div>
            <h3 class="font-medium mb-1">Individuals</h3>
            <ul class="list-disc list-inside text-base-content/80 flex flex-col gap-1">
              <li>Use, read and study the code freely.</li>
              <li>
                Change it for your own use. You don't have to share what you never distribute.
              </li>
              <li>If you give someone a changed copy, its source has to come with it.</li>
            </ul>
          </div>
          <div>
            <h3 class="font-medium mb-1">Non-profits and communities</h3>
            <ul class="list-disc list-inside text-base-content/80 flex flex-col gap-1">
              <li>Run your own copy of the site, or adapt it for your community.</li>
              <li>
                If people use your changed version over a network (a site you host, not only your
                own machine), you have to offer them its source.
              </li>
            </ul>
          </div>
          <div>
            <h3 class="font-medium mb-1">Companies</h3>
            <ul class="list-disc list-inside text-base-content/80 flex flex-col gap-1">
              <li>Commercial use is allowed.</li>
              <li>
                The network rule applies to you too. If you run a changed version as a service, even
                an internal one that is never released, the AGPL requires you to offer the source to
                anyone who interacts with it over the network.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section>
        <h2 class="text-lg font-semibold mb-3">Obligations</h2>
        <div class="overflow-x-auto border border-base-300 rounded-box">
          <table class="table">
            <tbody>
              <tr>
                <td class="font-medium whitespace-nowrap">Keep notices</td>
                <td class="text-base-content/70">
                  Leave copyright and license notices in place in anything you redistribute.
                </td>
              </tr>
              <tr>
                <td class="font-medium whitespace-nowrap">Offer the source to network users</td>
                <td class="text-base-content/70">
                  Running a changed version as a network service counts: offer its source to the
                  people who use it, not only to those you give a copy to.
                </td>
              </tr>
              <tr>
                <td class="font-medium whitespace-nowrap">State your changes</td>
                <td class="text-base-content/70">Say what you changed, and when.</td>
              </tr>
              <tr>
                <td class="font-medium whitespace-nowrap">Same license</td>
                <td class="text-base-content/70">
                  Changed or combined works stay under AGPL-3.0-or-later. They can't be moved to a
                  more permissive or a proprietary license.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="border border-primary/30 bg-primary/5 rounded-box p-4">
        <p class="text-base-content/80">
          <span class="font-medium">The one thing to remember:</span> if you run a changed version
          of Tuxery as a service other people can reach, even a private one, the AGPL requires you
          to make that version's source available to them. That's why we chose the AGPL over the
          plain GPL for a website.
        </p>
      </section>

      <section>
        <p class="text-sm text-base-content/70">
          This page is a summary in plain language, not legal advice. The license text in each
          repository is what applies. Full text:{" "}
          <a
            href="https://www.gnu.org/licenses/agpl-3.0.html"
            class="link link-primary"
            target="_blank"
            rel="noopener"
          >
            gnu.org/licenses/agpl-3.0
          </a>
          , or the{" "}
          <a
            href="https://github.com/tuxery/app/blob/main/LICENSE"
            class="link link-primary"
            target="_blank"
            rel="noopener"
          >
            LICENSE file
          </a>{" "}
          in this repository.
        </p>
      </section>
    </div>
  );
});

export const head: DocumentHead = {
  title: "License — Tuxery",
  meta: [
    {
      name: "description",
      content:
        "What Tuxery's license, AGPL-3.0-or-later, means for individuals, communities and companies, in plain language.",
    },
  ],
};
