import type { RequestHandler } from "@qwik.dev/router";
import { accountsFor, currentSession, neverCached } from "~/accounts/request";
import { isSameOrigin } from "~/accounts/session";
import { parseSynced } from "~/accounts/synced-settings";

/** Far above what the settings an account keeps can weigh (a theme and a short list of formats). */
const MAX_BODY_BYTES = 8 * 1024;

// Saves the signed-in person's settings in their account. POST, not PUT:
// the site's firewall only lets GET, HEAD and POST through.
export const onPost: RequestHandler = async (event) => {
  neverCached(event);
  const accounts = accountsFor(event);
  if (!accounts) throw event.error(404, "Not Found");
  if (!isSameOrigin(event.request, accounts.config.origin)) throw event.error(403, "Forbidden");
  const session = await currentSession(event, accounts.store);
  if (!session) throw event.error(401, "Not signed in");

  // The announced size first, so an oversized body isn't read at all.
  if (Number(event.request.headers.get("Content-Length")) > MAX_BODY_BYTES) {
    throw event.error(413, "Too large");
  }
  const text = await event.request.text();
  if (text.length > MAX_BODY_BYTES) throw event.error(413, "Too large");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw event.error(400, "Not JSON");
  }
  const settings = parseSynced(body);
  if (!settings) throw event.error(400, "Not settings");
  await accounts.store.saveSettings(session.accountId, JSON.stringify(settings), new Date());
  event.json(200, { saved: true });
};
