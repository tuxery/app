// What every account route starts with. Server-only.
import type { RequestEventBase } from "@qwik.dev/router";
import { resolveServerEnv } from "~/server-env";
import { accountsConfig, type AccountsConfig } from "./config";
import { hashSessionToken, SESSION_COOKIE } from "./session";
import { accountStore, type AccountStore, type Session } from "./store";

/**
 * Marks the answer as one browser's own: never kept by a shared cache or
 * the browser, whatever the root layout's `onGet` set before.
 */
export function neverCached(event: RequestEventBase): void {
  event.headers.set("Cache-Control", "no-store");
}

/** The accounts settings and database for this request, or `null` where the site has no accounts. */
export function accountsFor(
  event: RequestEventBase,
): { config: AccountsConfig; store: AccountStore } | null {
  const config = accountsConfig(resolveServerEnv(event.platform), event.url);
  return config ? { config, store: accountStore(config) } : null;
}

/** The session the request's cookie names, if it is still live, with what the database keeps of its token. */
export async function currentSession(
  event: RequestEventBase,
  store: AccountStore,
): Promise<(Session & { tokenHash: string }) | null> {
  const token = event.cookie.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = await hashSessionToken(token);
  const session = await store.findSession(tokenHash, new Date());
  return session ? { ...session, tokenHash } : null;
}
