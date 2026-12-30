import { component$ } from "@qwik.dev/core";
import { LuUser, LuUserCheck } from "@qwikest/icons/lucide";
import { useAccount } from "~/account";

/** Where a browser starts signing in. A full page load (`data-reload`): it answers with a redirect to another site. */
export const SIGN_IN_HREF = "/auth/sign-in/";

/**
 * The one place the site offers to sign in, at the top of /settings/: the
 * header shows nothing about accounts until someone is signed in, since
 * nearly nobody needs one. Nothing until the browser knows which of the
 * two states it is in, and nothing at all where the site has no accounts.
 */
export const AccountLine = component$(() => {
  const account = useAccount();
  if (!account.enabled || !account.checked.value) return null;
  return account.signedIn.value ? (
    <div class="flex flex-wrap items-center gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
      <LuUserCheck class="text-xl text-primary shrink-0" />
      <p class="text-sm grow">
        <span class="font-medium">Signed in.</span> Your settings are saved in your account.
      </p>
      <a href="/account/" class="btn btn-sm btn-soft">
        Your account
      </a>
    </div>
  ) : (
    <div class="flex flex-wrap items-center gap-3 rounded-box border border-base-300 bg-base-100 px-4 py-3">
      <LuUser class="text-xl text-base-content/70 shrink-0" />
      <p class="text-sm grow">
        <span class="font-medium">Want these settings on all your devices?</span> Sign in. It's
        optional.
      </p>
      <a href={SIGN_IN_HREF} data-reload rel="nofollow" class="btn btn-sm btn-soft btn-primary">
        Sign in
      </a>
    </div>
  );
});
