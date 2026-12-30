import type { RequestHandler } from "@qwik.dev/router";
import { accountsFor, currentSession, neverCached } from "~/accounts/request";
import { EXPIRED_COOKIE_OPTIONS, isSameOrigin, SESSION_COOKIE } from "~/accounts/session";

// Deletes the signed-in person's account: its settings and every browser's
// session go with it. Nothing is kept. Their brig·id account isn't Tuxery's
// to touch.
export const onPost: RequestHandler = async (event) => {
  neverCached(event);
  const accounts = accountsFor(event);
  if (!accounts) throw event.error(404, "Not Found");
  if (!isSameOrigin(event.request, accounts.config.origin)) throw event.error(403, "Forbidden");
  const session = await currentSession(event, accounts.store);
  if (!session) throw event.error(401, "Not signed in");
  await accounts.store.deleteAccount(session.accountId);
  event.cookie.set(SESSION_COOKIE, "", EXPIRED_COOKIE_OPTIONS);
  event.json(200, { deleted: true });
};
