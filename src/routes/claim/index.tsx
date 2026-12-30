import { component$ } from "@qwik.dev/core";
import { routeLoader$ } from "@qwik.dev/router";
import type { DocumentHead } from "@qwik.dev/router";
import { LuUserCheck, LuShieldCheck, LuPencilLine } from "@qwikest/icons/lucide";
import { getAppById } from "~/catalog";
import { useAccountsEnabled } from "~/routes/layout";
import { resolveServerEnv } from "~/server-env";

// `?app=<id>` is optional, purely cosmetic (a "Claim <name>" headline
// instead of the generic one) — the page itself is the same static
// explainer either way, no per-app content. A bad/missing id just falls
// back to the generic heading rather than a 404, since arriving here
// straight from a bookmark or a shared link should still work.
export const useClaimedApp = routeLoader$(
  async (requestEvent) => {
    const appId = requestEvent.url.searchParams.get("app");
    if (!appId) return null;
    const app = await getAppById(resolveServerEnv(requestEvent.platform), appId);
    return app ? { id: app.id, name: app.name } : null;
  },
  { search: ["app"] },
);

// Once the site has accounts, the first of the three is done.
const ACCOUNTS_PREREQUISITE = {
  icon: LuUserCheck,
  title: "User accounts",
  body: "A claim has to belong to someone who is signed in, and Tuxery has no accounts yet.",
};

const PREREQUISITES = [
  {
    icon: LuShieldCheck,
    title: "A way to check who you are",
    body: "We haven't decided yet how to confirm that someone is the app's developer or publisher.",
  },
  {
    icon: LuPencilLine,
    title: "Editing one detail at a time",
    body: "Today we can only include, exclude or merge a whole page. A developer can't yet correct a single detail of their own page.",
  },
];

export default component$(() => {
  const claimedApp = useClaimedApp();
  const app = claimedApp.value;
  const hasAccounts = useAccountsEnabled().value;
  const prerequisites = hasAccounts ? PREREQUISITES : [ACCOUNTS_PREREQUISITE, ...PREREQUISITES];

  return (
    <div class="flex flex-col gap-8 max-w-2xl">
      <div>
        <h1 class="text-3xl font-bold mb-2">
          {app ? `Claim ${app.name}` : "Claim your app's page"}
        </h1>
        <p class="text-base-content/70">
          Claiming a page will let an app's developers correct it themselves. It isn't available
          yet: Tuxery still needs {hasAccounts ? "two" : "three"} things.
        </p>
      </div>

      <ul class="flex flex-col gap-4">
        {prerequisites.map(({ icon: Icon, title, body }) => (
          <li key={title} class="flex gap-3">
            <Icon class="text-xl text-base-content/70 shrink-0 mt-0.5" />
            <div>
              <p class="font-medium">{title}</p>
              <p class="text-sm text-base-content/70">{body}</p>
            </div>
          </li>
        ))}
      </ul>

      {hasAccounts && (
        <p class="text-sm text-base-content/70">
          A claim will belong to an account. You can already{" "}
          <a href="/account/" class="link link-primary">
            open yours
          </a>
          .
        </p>
      )}

      <p class="text-sm text-base-content/70">
        Have a question or a problem in the meantime?{" "}
        <a href="/docs/contribute/" class="link link-primary">
          Get in touch
        </a>
        .
      </p>

      {app && (
        <a href={`/app/${encodeURIComponent(app.id)}/`} class="link link-primary text-sm">
          ← Back to {app.name}
        </a>
      )}
    </div>
  );
});

export const head: DocumentHead = {
  title: "Claim your app's page — Tuxery",
  meta: [
    {
      name: "description",
      content:
        "Developers can't claim their app's or game's page on Tuxery yet. Here's what's still needed.",
    },
  ],
};
