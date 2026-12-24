import { component$ } from "@qwik.dev/core";
import { routeLoader$ } from "@qwik.dev/router";
import type { DocumentHead } from "@qwik.dev/router";
import { getStats } from "~/catalog";
import { commitUrl, formatDateRange } from "~/build-info";
import { resolveServerEnv } from "~/server-env";

export const useStats = routeLoader$(async (requestEvent) =>
  getStats(resolveServerEnv(requestEvent.platform)),
);

export default component$(() => {
  const stats = useStats();

  return (
    <div class="flex flex-col gap-8">
      <div>
        <h1 class="text-3xl font-bold mb-2">Status</h1>
        <p class="text-base-content/70 max-w-2xl">
          Where Tuxery stands today. Work in progress is tracked on the{" "}
          <a
            href="https://github.com/orgs/tuxery/projects/1"
            class="link link-primary"
            target="_blank"
            rel="noopener"
          >
            Tuxery GitHub Project
          </a>
          .
        </p>
      </div>

      {/* A 2x2 grid of single stats, not one daisyUI `stats` row: four
          figures, two of them long, never fit side by side in the docs
          column, and `stats` scrolls sideways instead of wrapping. */}
      <div class="grid sm:grid-cols-2 gap-3">
        <div class="stat rounded-box border border-base-300 bg-base-100 shadow">
          <div class="stat-title">Apps and games listed</div>
          <div class="stat-value text-primary">{stats.value.total.toLocaleString()}</div>
        </div>
        <div class="stat rounded-box border border-base-300 bg-base-100 shadow">
          <div class="stat-title">Catalog last rebuilt</div>
          <div class="stat-value text-lg whitespace-normal break-words">
            {stats.value.generatedAt ? new Date(stats.value.generatedAt).toLocaleDateString() : "—"}
          </div>
          <div class="stat-desc whitespace-normal">
            Update dates for each app aren't tracked yet
          </div>
        </div>
        {stats.value.buildInfo?.sources && (
          <div class="stat rounded-box border border-base-300 bg-base-100 shadow">
            <div class="stat-title">Sources last read</div>
            <div class="stat-value text-lg whitespace-normal break-words">
              {formatDateRange(
                stats.value.buildInfo.sources.oldest,
                stats.value.buildInfo.sources.newest,
              )}
            </div>
            <div class="stat-desc whitespace-normal">
              From the oldest source to the newest. The rebuild date is when they were merged.
            </div>
          </div>
        )}
        {stats.value.buildInfo?.catalog && (
          <div class="stat rounded-box border border-base-300 bg-base-100 shadow">
            <div class="stat-title">Catalog code version</div>
            <div class="stat-value text-lg whitespace-normal break-words">
              <a
                href={commitUrl("catalog", stats.value.buildInfo.catalog.commit)}
                class="link link-hover"
                target="_blank"
                rel="noopener"
              >
                {stats.value.buildInfo.catalog.commit}
              </a>
            </div>
            <div class="stat-desc whitespace-normal">
              The version of the code that produced this data
            </div>
          </div>
        )}
      </div>

      <p class="text-base-content/70">
        For the list of sources and how each one is read, see{" "}
        <a href="/docs/sources/" class="link link-primary">
          Sources
        </a>
        .
      </p>

      <section>
        <h2 class="text-lg font-semibold mb-2">What's next</h2>
        <p class="text-base-content/80">
          Planned work is on the{" "}
          <a href="/docs/roadmap/" class="link link-primary">
            Roadmap
          </a>
          , and what's already done is on{" "}
          <a href="/docs/changelog/" class="link link-primary">
            What's new
          </a>
          .
        </p>
      </section>

      <section>
        <h2 class="text-lg font-semibold mb-2">Contribute</h2>
        <p class="text-base-content/80">
          Tuxery is a small, community-run project. Help is most useful on the data, and on the code
          of the site and its pipeline.{" "}
          <a href="/docs/contribute/" class="link link-primary">
            How to contribute
          </a>{" "}
          says where to start.
        </p>
      </section>

      <section>
        <h2 class="text-lg font-semibold mb-2">Sponsoring</h2>
        <p class="text-base-content/80">
          For now, Tuxery runs on the free plans of the services it uses, which is enough for a
          small community project. Some things people may want, such as a public API, would cost
          more than what's free. If we get there, sponsoring will be part of how it's paid for.
        </p>
      </section>
    </div>
  );
});

export const head: DocumentHead = {
  title: "Status — Tuxery",
  meta: [
    {
      name: "description",
      content:
        "Where Tuxery stands: the size of the catalog, when its data was last updated, and what's next.",
    },
  ],
};
