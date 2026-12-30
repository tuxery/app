import type { RequestHandler } from "@qwik.dev/router";
import { loadClientKey } from "~/accounts/client-key";
import { finish, SignInError, type Transaction } from "~/accounts/oidc";
import { accountsFor, neverCached } from "~/accounts/request";
import {
  decodeCookieValue,
  EXPIRED_COOKIE_OPTIONS,
  hashSessionToken,
  newSessionToken,
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  SESSION_DAYS,
  SIGN_IN_COOKIE,
} from "~/accounts/session";

function readTransaction(value: unknown): Transaction | null {
  const { state, nonce, verifier } = (value ?? {}) as Partial<Transaction>;
  return typeof state === "string" && typeof nonce === "string" && typeof verifier === "string"
    ? { state, nonce, verifier }
    : null;
}

// The person is back from the brig·id server. Whatever happens they land on
// /account/, which says what it finds: signed in, or why not. The answer is
// checked against the sign-in this browser started (its cookie), so a link
// to this address made by someone else signs nobody in.
export const onGet: RequestHandler = async (event) => {
  neverCached(event);
  const accounts = accountsFor(event);
  const clientKey = accounts && (await loadClientKey(accounts.config.clientKey));
  if (!accounts || !clientKey) throw event.error(404, "Not Found");

  const transaction = readTransaction(decodeCookieValue(event.cookie.get(SIGN_IN_COOKIE)?.value));
  event.cookie.set(SIGN_IN_COOKIE, "", EXPIRED_COOKIE_OPTIONS);
  if (!transaction) throw event.redirect(302, "/account/?error=expired");

  try {
    const identity = await finish({ ...accounts.config, clientKey }, event.url, transaction);
    const now = new Date();
    const accountId = await accounts.store.findOrCreateAccount(identity, now);
    const token = newSessionToken();
    await accounts.store.createSession(
      accountId,
      await hashSessionToken(token),
      now,
      new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000),
    );
    event.cookie.set(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);
  } catch (cause) {
    if (cause instanceof SignInError && cause.kind === "cancelled") {
      throw event.redirect(302, "/account/?error=cancelled");
    }
    console.error("[accounts] sign-in failed:", cause);
    throw event.redirect(302, "/account/?error=failed");
  }
  throw event.redirect(302, "/account/");
};
