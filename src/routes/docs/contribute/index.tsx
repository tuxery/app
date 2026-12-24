import { component$ } from "@qwik.dev/core";
import type { DocumentHead } from "@qwik.dev/router";
import {
  LuBug,
  LuCode,
  LuFlag,
  LuGithub,
  LuHeartHandshake,
  LuPackagePlus,
  LuPuzzle,
  LuSprout,
} from "@qwikest/icons/lucide";
import {
  labelledIssuesUrl,
  reportDataProblemUrl,
  reportWebsiteProblemUrl,
  requestAdditionUrl,
} from "~/contribute-links";

// No payment processor (GitHub Sponsors, Open Collective, ...) is set up
// yet — direct email is the only channel until one is. Kept as a named
// constant since it's the kind of thing likely to get reused (footer,
// About) once financial support is a real, non-manual flow.
const SPONSOR_EMAIL = "sponsoring@tuxery.store";

interface Way {
  icon: typeof LuFlag;
  title: string;
  body: string;
  href: string;
  cta: string;
}

// Every link opens the right GitHub form already filled in where it can
// be (see `~/contribute-links`), so nobody has to work out which repo or
// template a report belongs to.
const GROUPS: { title: string; intro?: string; feedbackForm?: boolean; ways: Way[] }[] = [
  {
    title: "Tell us what's wrong or missing",
    intro:
      "This is the most useful help, and it takes a minute. Each link opens a short form on GitHub (you need a free account).",
    feedbackForm: true,
    ways: [
      {
        icon: LuFlag,
        title: "Report a mistake about an app",
        body: "Two apps shown as one, a wrong category, outdated details, an app shown twice. It's quicker from the app's own page: its report link already says which app.",
        href: reportDataProblemUrl(),
        cta: "Report a mistake",
      },
      {
        icon: LuPackagePlus,
        title: "Suggest an app, a source or a distribution",
        body: "An app Tuxery doesn't list, or a store or distribution it doesn't read yet.",
        href: requestAdditionUrl(),
        cta: "Suggest an addition",
      },
      {
        icon: LuBug,
        title: "Report a website problem",
        body: "A page that breaks, something confusing, or something hard to use with a keyboard, a screen reader or zoom.",
        href: reportWebsiteProblemUrl(),
        cta: "Report a website problem",
      },
    ],
  },
  {
    title: "Help build it",
    intro: "Tuxery is open source: both this site and the code that gathers the data.",
    ways: [
      {
        icon: LuSprout,
        title: "Start with a small task",
        body: 'Issues labelled "good first issue" are small enough for a first contribution.',
        href: labelledIssuesUrl("good first issue"),
        cta: "See good first issues",
      },
      {
        icon: LuPuzzle,
        title: "Fill a gap in a source",
        body: "What Tuxery gets from each source, detail by detail, and why the rest is missing. Some gaps are only waiting for someone to fill them.",
        href: "/docs/source-gaps/",
        cta: "See what each source is missing",
      },
      {
        icon: LuCode,
        title: "Contribute code",
        body: 'The code that reads the sources and cleans the data is in tuxery/catalog. The website is in tuxery/app. Issues labelled "help wanted" are open to anyone.',
        href: labelledIssuesUrl("help wanted"),
        cta: "See help-wanted issues",
      },
    ],
  },
  {
    title: "Support the project",
    ways: [
      {
        icon: LuHeartHandshake,
        title: "Support Tuxery with money",
        body: "There's no donation page yet. For now, write to us and we'll work it out.",
        href: `mailto:${SPONSOR_EMAIL}`,
        cta: SPONSOR_EMAIL,
      },
    ],
  },
];

export default component$(() => {
  return (
    <div class="flex flex-col gap-10 max-w-2xl">
      <div>
        <h1 class="text-3xl font-bold mb-2">How to contribute</h1>
        <p class="text-base-content/70">
          Tuxery is a small, open project. Here's how you can help today.
        </p>
      </div>

      {GROUPS.map((group) => (
        <section key={group.title} class="flex flex-col gap-3">
          <h2 class="text-lg font-semibold">{group.title}</h2>
          {group.intro && (
            <p class="text-sm text-base-content/70 -mt-1">
              {group.intro}
              {group.feedbackForm && (
                <>
                  {" "}
                  No account? Use the{" "}
                  <a href="/feedback/" class="link link-primary">
                    feedback form
                  </a>
                  .
                </>
              )}
            </p>
          )}
          <div class="grid gap-4 sm:grid-cols-2">
            {group.ways.map((way) => {
              // Only links leaving the site open a new tab.
              const external = !way.href.startsWith("/");
              return (
                // The title is the link, stretched over the whole card, so
                // its accessible name is the title rather than all the text.
                <div
                  key={way.title}
                  class="card relative bg-base-100 border border-base-300 hover:border-primary/40 hover:shadow-md transition-shadow"
                >
                  <div class="card-body">
                    <way.icon class="text-2xl text-primary mb-1" />
                    <h3 class="card-title text-base">
                      <a
                        href={way.href}
                        target={external ? "_blank" : undefined}
                        rel={external ? "noopener" : undefined}
                        class="after:absolute after:inset-0 after:rounded-box focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-base-content"
                      >
                        {way.title}
                      </a>
                    </h3>
                    <p class="text-sm text-base-content/70">{way.body}</p>
                    <span class="text-sm text-primary mt-2" aria-hidden="true">
                      {way.cta} →
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <div class="border border-dashed border-base-300 rounded-box p-6 text-sm text-base-content/70">
        Planned, but not there yet: reporting or proposing a merge from an app's page, a form to
        submit an app or game, and a way for developers to claim their app's page. Until then, use
        the GitHub forms above.
      </div>

      <a
        href="https://github.com/tuxery"
        target="_blank"
        rel="noopener"
        class="btn btn-outline self-start gap-2"
      >
        <LuGithub class="text-lg" />
        Tuxery on GitHub
      </a>
    </div>
  );
});

export const head: DocumentHead = {
  title: "How to contribute — Tuxery",
  meta: [
    {
      name: "description",
      content:
        "How to help Tuxery: report mistakes about an app or problems on the website, suggest apps and sources, contribute code.",
    },
  ],
};
