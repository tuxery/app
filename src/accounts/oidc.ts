// Signing in with a brig·id server: the OpenID Connect Authorization Code
// flow with PKCE, through an ordinary library (oauth4webapi). Server-only.
// What comes back is an identifier and nothing else: Tuxery asks for no
// attribute. Unit-tested against a fake server in oidc.spec.ts.
import * as oauth from "oauth4webapi";
import type { ClientKey } from "./client-key";

export interface OidcConfig {
  issuer: string;
  clientId: string;
  redirectUri: string;
  clientKey: ClientKey;
  /** For tests. */
  fetch?: typeof fetch;
}

/** What is remembered between sending the person away and their return. */
export interface Transaction {
  state: string;
  nonce: string;
  verifier: string;
}

/** Who signed in: the server and the identifier it gives this person for Tuxery, always used together. */
export interface Identity {
  issuer: string;
  subject: string;
}

/** The server said no, or its answer could not be trusted. */
export class SignInError extends Error {
  /** `cancelled` when the person went back without signing in, `failed` otherwise. */
  kind: "cancelled" | "failed";
  constructor(kind: "cancelled" | "failed", message: string) {
    super(message);
    this.name = "SignInError";
    this.kind = kind;
  }
}

function requestOptions(config: OidcConfig) {
  return {
    // Plain http is for a server on this machine, in tests and development.
    [oauth.allowInsecureRequests]: new URL(config.issuer).protocol === "http:",
    ...(config.fetch ? { [oauth.customFetch]: config.fetch } : {}),
  };
}

// What a server publishes about itself, kept per isolate: `/auth/sign-in/`
// is open to anyone, and without this every hit would ask the server again.
const DISCOVERY_TTL_MS = 10 * 60 * 1000;
const discovered = new Map<string, { server: oauth.AuthorizationServer; at: number }>();

async function discover(config: OidcConfig): Promise<oauth.AuthorizationServer> {
  const known = discovered.get(config.issuer);
  if (known && Date.now() - known.at < DISCOVERY_TTL_MS) return known.server;
  const issuer = new URL(config.issuer);
  try {
    const response = await oauth.discoveryRequest(issuer, {
      algorithm: "oidc",
      ...requestOptions(config),
    });
    const server = await oauth.processDiscoveryResponse(issuer, response);
    discovered.set(config.issuer, { server, at: Date.now() });
    return server;
  } catch {
    throw new SignInError("failed", `The server at ${issuer.host} did not describe itself.`);
  }
}

/** For tests: forgets what servers published. */
export function forgetDiscovery(): void {
  discovered.clear();
}

/** Where to send the person, and what to remember until they come back. */
export async function begin(config: OidcConfig): Promise<{ url: URL; transaction: Transaction }> {
  const server = await discover(config);
  if (!server.authorization_endpoint) {
    throw new SignInError("failed", "The server names no authorization endpoint.");
  }
  const transaction: Transaction = {
    state: oauth.generateRandomState(),
    nonce: oauth.generateRandomNonce(),
    verifier: oauth.generateRandomCodeVerifier(),
  };
  const url = new URL(server.authorization_endpoint);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  // `openid` alone asks for the identifier and nothing else.
  url.searchParams.set("scope", "openid");
  url.searchParams.set("state", transaction.state);
  url.searchParams.set("nonce", transaction.nonce);
  url.searchParams.set(
    "code_challenge",
    await oauth.calculatePKCECodeChallenge(transaction.verifier),
  );
  url.searchParams.set("code_challenge_method", "S256");
  return { url, transaction };
}

/**
 * The person is back at `returnedTo`: checks the answer against what was
 * remembered, exchanges the code, verifies the ID token (signature, issuer,
 * audience, nonce, expiry) and returns who signed in.
 */
export async function finish(
  config: OidcConfig,
  returnedTo: URL,
  transaction: Transaction,
): Promise<Identity> {
  const server = await discover(config);
  const client: oauth.Client = { client_id: config.clientId };
  try {
    const params = oauth.validateAuthResponse(server, client, returnedTo, transaction.state);
    const response = await oauth.authorizationCodeGrantRequest(
      server,
      client,
      oauth.PrivateKeyJwt({ key: config.clientKey.key, kid: config.clientKey.kid }),
      params,
      config.redirectUri,
      transaction.verifier,
      requestOptions(config),
    );
    const result = await oauth.processAuthorizationCodeResponse(server, client, response, {
      expectedNonce: transaction.nonce,
      requireIdToken: true,
    });
    // The library trusts an ID token received straight from the token
    // endpoint over TLS; its signature is checked all the same, against the
    // keys the server publishes.
    await oauth.validateApplicationLevelSignature(server, response, requestOptions(config));
    const claims = oauth.getValidatedIdTokenClaims(result);
    if (!claims?.sub) throw new SignInError("failed", "The server sent no identifier.");
    return { issuer: claims.iss, subject: claims.sub };
  } catch (cause) {
    if (cause instanceof SignInError) throw cause;
    if (cause instanceof oauth.AuthorizationResponseError) {
      throw new SignInError(
        cause.error === "access_denied" ? "cancelled" : "failed",
        `The server refused the request (${cause.error}).`,
      );
    }
    throw new SignInError("failed", "The server's answer could not be verified.");
  }
}
