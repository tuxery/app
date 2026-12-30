import type { RequestHandler } from "@qwik.dev/router";
import { accountsFor, currentSession, neverCached } from "~/accounts/request";
import { EXPIRED_COOKIE_OPTIONS, SESSION_COOKIE } from "~/accounts/session";
import { parseSynced, type AccountAnswer, type SyncedSettings } from "~/accounts/synced-settings";

function storedSettings(text: string | null): SyncedSettings | null {
  if (text === null) return null;
  try {
    return parseSynced(JSON.parse(text));
  } catch {
    return null;
  }
}

// Whether this browser is signed in, and the settings its account keeps.
// Pages are the same for everyone and cached as such, so a page asks this
// from the browser, and only a browser that signed in asks at all.
export const onGet: RequestHandler = async (event) => {
  neverCached(event);
  const accounts = accountsFor(event);
  if (!accounts) throw event.error(404, "Not Found");
  const session = await currentSession(event, accounts.store);
  if (!session) {
    // A cookie that names no live session is of no use to the browser.
    if (event.cookie.has(SESSION_COOKIE))
      event.cookie.set(SESSION_COOKIE, "", EXPIRED_COOKIE_OPTIONS);
    event.json(200, { signedIn: false } satisfies AccountAnswer);
    return;
  }
  event.json(200, {
    signedIn: true,
    since: session.signedInAt,
    settings: storedSettings(session.settings),
  } satisfies AccountAnswer);
};
