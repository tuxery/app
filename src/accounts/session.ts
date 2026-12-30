// The cookies of a signed-in browser. Server-only. Tuxery sets no cookie
// for anyone else: these two exist only from the moment someone chooses to
// sign in. Pure apart from the Web Crypto calls, unit-tested in
// session.spec.ts.

/**
 * Keeps a browser signed in: a random token, of which the database only
 * holds the SHA-256 (`~/accounts/store`). `__Host-`: this exact host only,
 * https only, the whole site.
 */
export const SESSION_COOKIE = "__Host-tuxery-session";

/** Remembers a sign-in in progress (`Transaction`) while the person is on the brig·id server's pages. */
export const SIGN_IN_COOKIE = "__Host-tuxery-signin";

/** How long a browser stays signed in. */
export const SESSION_DAYS = 30;

/** How long a person has to come back from the brig·id server. */
export const SIGN_IN_MINUTES = 10;

const base = { path: "/", httpOnly: true, secure: true, sameSite: "lax" } as const;

export const SESSION_COOKIE_OPTIONS = { ...base, maxAge: SESSION_DAYS * 24 * 60 * 60 };
export const SIGN_IN_COOKIE_OPTIONS = { ...base, maxAge: SIGN_IN_MINUTES * 60 };
/**
 * What removing either cookie takes: the same cookie again, empty and
 * already expired. A browser ignores anything named `__Host-` that isn't
 * marked `Secure` with `Path=/`, a removal included, so a plain "delete"
 * would leave the cookie in place.
 */
export const EXPIRED_COOKIE_OPTIONS = { ...base, maxAge: 0 };

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A value as cookie-safe text: JSON's quotes and commas aren't allowed in a cookie as they are. */
export function encodeCookieValue(value: unknown): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

/** What `encodeCookieValue` was given, or `undefined` for anything it didn't write. */
export function decodeCookieValue(text: string | undefined): unknown {
  if (!text) return undefined;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

/** A new session token: 256 random bits. */
export function newSessionToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** What the database keeps of a session token. */
export async function hashSessionToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Whether a request that changes something comes from the site's own pages:
 * its `Origin` is the site's. The session cookie is `SameSite=Lax`, so
 * another site's POST doesn't carry it anyway; this refuses it outright.
 */
export function isSameOrigin(request: Request, origin: string): boolean {
  return request.headers.get("Origin") === origin;
}
