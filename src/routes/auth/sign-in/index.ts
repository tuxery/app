import type { RequestHandler } from "@qwik.dev/router";
import { loadClientKey } from "~/accounts/client-key";
import { begin } from "~/accounts/oidc";
import { accountsFor, neverCached } from "~/accounts/request";
import { encodeCookieValue, SIGN_IN_COOKIE, SIGN_IN_COOKIE_OPTIONS } from "~/accounts/session";

// Sends the person to the brig·id server's own pages, and remembers the
// sign-in in progress in a cookie until they come back to /auth/callback/.
// A link, not a form: the site's `form-action 'self'` policy would stop a
// form whose answer redirects to another site.
export const onGet: RequestHandler = async (event) => {
  neverCached(event);
  const accounts = accountsFor(event);
  const clientKey = accounts && (await loadClientKey(accounts.config.clientKey));
  if (!accounts || !clientKey) throw event.error(404, "Not Found");
  let destination: URL;
  try {
    const { url, transaction } = await begin({ ...accounts.config, clientKey });
    event.cookie.set(SIGN_IN_COOKIE, encodeCookieValue(transaction), SIGN_IN_COOKIE_OPTIONS);
    destination = url;
  } catch (cause) {
    console.error("[accounts] sign-in could not start:", cause);
    throw event.redirect(302, "/account/?error=failed");
  }
  throw event.redirect(302, destination.href);
};
