import type { RequestHandler } from "@qwik.dev/router";
import { accountsFor, currentSession, neverCached } from "~/accounts/request";
import { EXPIRED_COOKIE_OPTIONS, isSameOrigin, SESSION_COOKIE } from "~/accounts/session";

// Signs this browser out: its session is forgotten and its cookie removed.
// The settings the browser holds stay as they are.
export const onPost: RequestHandler = async (event) => {
  neverCached(event);
  const accounts = accountsFor(event);
  if (!accounts) throw event.error(404, "Not Found");
  if (!isSameOrigin(event.request, accounts.config.origin)) throw event.error(403, "Forbidden");
  const session = await currentSession(event, accounts.store);
  if (session) await accounts.store.deleteSession(session.tokenHash);
  event.cookie.set(SESSION_COOKIE, "", EXPIRED_COOKIE_OPTIONS);
  event.json(200, { signedIn: false });
};
