// Server-only, like `~/catalog`: reads the Worker's secrets, so it must only
// be referenced inside a RequestHandler or a routeLoader$.
//
// Accounts are optional, for visitors and for a deployment alike: without
// the three settings below, the site has no sign-in at all (every account
// route answers 404 and nothing offers to sign in).
import { CANONICAL_ORIGIN } from "~/seo";
import type { ServerEnv } from "~/server-env";

/**
 * The brig·id server people sign in with: the project's own. A person is
 * known by this address and the identifier it gives together, never by the
 * identifier alone, so other servers can be accepted later.
 */
export const DEFAULT_ISSUER = "https://helm.brig.id";

/**
 * Where Tuxery describes itself to a brig·id server, which reads it when
 * someone signs in: the site is registered nowhere. This address is the
 * site's identifier there, and the identifier a server gives each person
 * is made from it: it must never change.
 */
export const CLIENT_DOCUMENT_PATH = "/oauth-client-metadata.json";

/** Where the server sends the person back; listed in the document. */
export const CALLBACK_PATH = "/auth/callback/";

export interface AccountsConfig {
  issuer: string;
  /** The address of the document for this origin. */
  clientId: string;
  redirectUri: string;
  origin: string;
  databaseUrl: string;
  databaseAuthToken: string | undefined;
  /** The private JWK the site signs with (`~/accounts/client-key`). */
  clientKey: string;
}

/**
 * The hosts sign-in works on: the site, its pull-request Previews, and this
 * machine during development. Anywhere else (a workers.dev address) the
 * document would describe a site nobody asked for.
 */
export function isAccountsHost(hostname: string): boolean {
  return (
    hostname === new URL(CANONICAL_ORIGIN).hostname ||
    hostname.endsWith(".preview.tuxery.store") ||
    isLocalHost(hostname)
  );
}

const isLocalHost = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";

/**
 * The origin the site names itself by for a request to `url`: always https
 * outside this machine, whatever scheme the request came with, so the
 * permanent address below can't come out as an `http://` one.
 */
function siteOrigin(url: URL): string {
  return isLocalHost(url.hostname) ? url.origin : `https://${url.host}`;
}

/** The accounts settings for a request to `url`, or `null` where the site has no accounts. */
export function accountsConfig(env: ServerEnv, url: URL): AccountsConfig | null {
  if (!env.ACCOUNTS_DB_URL || !env.ACCOUNTS_CLIENT_KEY) return null;
  if (!isAccountsHost(url.hostname)) return null;
  const origin = siteOrigin(url);
  return {
    issuer: env.ACCOUNTS_ISSUER || DEFAULT_ISSUER,
    clientId: `${origin}${CLIENT_DOCUMENT_PATH}`,
    redirectUri: `${origin}${CALLBACK_PATH}`,
    origin,
    databaseUrl: env.ACCOUNTS_DB_URL,
    databaseAuthToken: env.ACCOUNTS_DB_AUTH_TOKEN,
    clientKey: env.ACCOUNTS_CLIENT_KEY,
  };
}
