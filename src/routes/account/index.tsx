import { component$, useSignal, useVisibleTask$, type Signal } from "@qwik.dev/core";
import type { DocumentHead } from "@qwik.dev/router";
import {
  LuCloud,
  LuLogOut,
  LuMonitor,
  LuShieldCheck,
  LuUser,
  LuUserCheck,
} from "@qwikest/icons/lucide";
import { deleteAccount, refreshAccount, signOut, useAccount } from "~/account";
import { SIGN_IN_HREF } from "~/components/account-line/account-line";
import { findOsEntry } from "~/os-catalog";
import { useSettings, type Theme } from "~/settings";

const THEME_LABELS: Record<Theme, string> = {
  light: "Light",
  dark: "Dark",
  system: "Same as your system",
};

/** Why a sign-in ended without one, from /auth/callback/'s `?error=`. Read in the browser: the page itself is the same for everyone. */
const SIGN_IN_ERRORS: Record<string, string> = {
  cancelled: "You came back without signing in.",
  expired: "That took too long, so signing in was stopped. Try again.",
  failed: "Signing in didn't work. Try again in a moment.",
};

const formatDay = (iso: string | undefined) => {
  const date = iso ? new Date(iso) : undefined;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : undefined;
};

const SectionTitle = component$<{ text: string }>(({ text }) => (
  <h2 class="text-xs font-semibold text-base-content/70 uppercase tracking-wide">{text}</h2>
));

const Row = component$<{ label: string; value: string }>(({ label, value }) => (
  <div class="flex justify-between gap-4 py-2 text-sm">
    <dt class="text-base-content/70">{label}</dt>
    <dd class="font-medium text-right">{value}</dd>
  </div>
));

const SignedOut = component$<{ notice?: string; enabled: boolean }>(({ notice, enabled }) => (
  <div class="flex flex-col gap-6 max-w-2xl">
    <h1 class="text-3xl font-bold">Your account</h1>
    {notice && <output class="alert alert-soft">{notice}</output>}
    <div class="flex gap-3">
      <LuUser class="text-2xl text-base-content/70 shrink-0 mt-0.5" />
      <div class="flex flex-col gap-3">
        <p class="font-medium">You don't need an account to use Tuxery.</p>
        {enabled ? (
          <>
            <p class="text-sm text-base-content/70">
              Signing in keeps your theme and the formats you show or hide on all your devices.
              Later, it will also be how an app's developers claim its page.
            </p>
            <div>
              <a href={SIGN_IN_HREF} data-reload rel="nofollow" class="btn btn-primary">
                Sign in
              </a>
            </div>
            <p class="text-sm text-base-content/70">
              You sign in with{" "}
              <a href="https://brig.id" class="link" target="_blank" rel="noopener">
                brig·id
              </a>
              , which gives Tuxery an account number and nothing else: no name, no email address.
              For now, brig·id accounts are by invitation.
            </p>
          </>
        ) : (
          <p class="text-sm text-base-content/70">Accounts aren't available here yet.</p>
        )}
      </div>
    </div>
  </div>
));

const DeleteAccount = component$<{ deleted: Signal<boolean> }>(({ deleted }) => {
  const account = useAccount();
  const asking = useSignal(false);
  const failed = useSignal(false);
  return (
    <section class="flex flex-col gap-2">
      <SectionTitle text="Delete your account" />
      <p class="text-sm text-base-content/70">
        This removes your account and your saved settings from Tuxery. Your brig·id account isn't
        touched.
      </p>
      {asking.value ? (
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="btn btn-sm btn-error"
            onClick$={async () => {
              failed.value = !(await deleteAccount(account));
              if (!failed.value) deleted.value = true;
            }}
          >
            Yes, delete my account
          </button>
          <button
            type="button"
            class="btn btn-sm btn-ghost"
            onClick$={() => (asking.value = false)}
          >
            Keep it
          </button>
        </div>
      ) : (
        <div>
          <button
            type="button"
            class="btn btn-sm btn-outline btn-error"
            onClick$={() => (asking.value = true)}
          >
            Delete account
          </button>
        </div>
      )}
      {failed.value && (
        <p class="text-sm text-error" role="alert">
          That didn't work. Try again in a moment.
        </p>
      )}
    </section>
  );
});

const SignedIn = component$<{ deleted: Signal<boolean> }>(({ deleted }) => {
  const account = useAccount();
  const settings = useSettings();
  const groups = settings.installGroups.value;
  const hidden = groups.filter((group) => group.shown === "off").map((group) => group.label);
  const alwaysShown = groups.filter((group) => group.shown === "on").map((group) => group.label);
  const setupsDone = groups
    .flatMap((group) => group.specialRepos)
    .filter((repo) => repo.activated === "on")
    .map((repo) => repo.label);
  const os = findOsEntry(settings.osId.value);
  const since = formatDay(account.since.value);
  const signOutFailed = useSignal(false);

  return (
    <div class="flex flex-col gap-8 max-w-4xl">
      <div class="flex flex-wrap items-center gap-4">
        <LuUserCheck class="text-4xl text-primary shrink-0" />
        <div class="grow">
          <h1 class="text-3xl font-bold">Your account</h1>
          <p class="text-sm text-base-content/70">
            {since ? `Signed in since ${since}, with brig·id.` : "Signed in with brig·id."}
          </p>
        </div>
        <button
          type="button"
          class="btn btn-soft gap-2"
          onClick$={async () => {
            signOutFailed.value = !(await signOut(account));
          }}
        >
          <LuLogOut /> Sign out
        </button>
      </div>
      {signOutFailed.value && (
        <p class="text-sm text-error" role="alert">
          Signing out didn't work. Try again in a moment.
        </p>
      )}

      <div class="flex flex-col gap-3">
        <div class="grid gap-4 md:grid-cols-2">
          <section class="rounded-box border border-base-300 bg-base-100 p-4 flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <LuCloud class="text-lg text-primary" />
              <h2 class="font-semibold">Saved in your account</h2>
            </div>
            <p class="text-sm text-base-content/70">You find these on every device.</p>
            <dl class="divide-y divide-base-300 mt-1">
              <Row label="Theme" value={THEME_LABELS[settings.theme.value]} />
              <Row label="Formats you hide" value={hidden.length ? hidden.join(", ") : "None"} />
              {alwaysShown.length > 0 && (
                <Row label="Formats you always show" value={alwaysShown.join(", ")} />
              )}
            </dl>
          </section>
          <section class="rounded-box border border-base-300 bg-base-100 p-4 flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <LuMonitor class="text-lg text-base-content/70" />
              <h2 class="font-semibold">Kept on this device</h2>
            </div>
            <p class="text-sm text-base-content/70">
              These can differ from one computer to the next.
            </p>
            <dl class="divide-y divide-base-300 mt-1">
              <Row label="Operating system" value={os ? os.label : "Not chosen"} />
              <Row
                label="Setups already done"
                value={setupsDone.length ? setupsDone.join(", ") : "None"}
              />
            </dl>
          </section>
        </div>
        <div>
          <a href="/settings/" class="link link-primary text-sm">
            Change these in settings
          </a>
        </div>
      </div>

      <section class="flex flex-col gap-2">
        <SectionTitle text="Your pages" />
        <p class="text-sm text-base-content/70">
          None yet. Is one of the apps or games on Tuxery yours?{" "}
          <a href="/claim/" class="link link-primary">
            Claim its page
          </a>
          .
        </p>
      </section>

      <section class="flex flex-col gap-2">
        <SectionTitle text="What Tuxery knows about you" />
        <p class="text-sm text-base-content/70 flex gap-2">
          <LuShieldCheck class="text-lg shrink-0 mt-0.5" />
          <span>
            An account number that brig·id made for Tuxery only, and the settings above. No name, no
            email address.
          </span>
        </p>
      </section>

      <DeleteAccount deleted={deleted} />
    </div>
  );
});

export default component$(() => {
  const account = useAccount();
  const settings = useSettings();
  const notice = useSignal<string | undefined>(undefined);
  const deleted = useSignal(false);

  // The layout asks on a page load; arriving here from another page of the
  // site (no load) asks again, since this page shows the account itself.
  // "document-ready": this component's root is another component in two of
  // its three states, so there is no element of its own to wait to see.
  useVisibleTask$(
    ({ track }) => {
      if (!track(() => settings.hydrated.value)) return;
      const error = new URLSearchParams(window.location.search).get("error");
      if (error) notice.value = SIGN_IN_ERRORS[error] ?? SIGN_IN_ERRORS.failed;
      void refreshAccount(account, settings, { force: true });
    },
    { strategy: "document-ready" },
  );

  if (!account.checked.value) {
    // Neither state yet: the page's place, so nothing jumps when it comes.
    return <div class="min-h-[40vh]" aria-busy="true" />;
  }
  if (account.signedIn.value) return <SignedIn deleted={deleted} />;
  return (
    <SignedOut
      enabled={account.enabled}
      notice={deleted.value ? "Your account was deleted." : notice.value}
    />
  );
});

export const head: DocumentHead = {
  title: "Your account — Tuxery",
  meta: [
    {
      name: "description",
      content:
        "Your Tuxery account. It's optional: it keeps your settings on all your devices. You never need one to use Tuxery.",
    },
  ],
};
