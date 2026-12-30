// The key Tuxery proves who it is with when it exchanges a sign-in code
// (`private_key_jwt`): a P-256 private key kept as a Worker secret, whose
// public half the site publishes in its document. No secret is shared with
// any brig·id server, and the key can be replaced at any time: servers read
// the document again within the hour. Pure, unit-tested in client-key.spec.ts.
import { CLIENT_DOCUMENT_PATH, CALLBACK_PATH } from "./config";

export interface ClientKey {
  key: CryptoKey;
  kid: string;
  publicJwk: {
    kty: "EC";
    crv: "P-256";
    x: string;
    y: string;
    kid: string;
    use: "sig";
    alg: "ES256";
  };
}

/** Reads `ACCOUNTS_CLIENT_KEY`: a private JWK of curve P-256 with a `kid` (README: how to make one). `null` for anything else. */
export async function loadClientKey(text: string): Promise<ClientKey | null> {
  let jwk: { kty?: string; crv?: string; x?: string; y?: string; d?: string; kid?: string };
  try {
    jwk = JSON.parse(text);
  } catch {
    return null;
  }
  if (jwk?.kty !== "EC" || jwk.crv !== "P-256" || !jwk.d || !jwk.x || !jwk.y || !jwk.kid) {
    return null;
  }
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    return {
      key,
      kid: jwk.kid,
      publicJwk: {
        kty: "EC",
        crv: "P-256",
        x: jwk.x,
        y: jwk.y,
        kid: jwk.kid,
        use: "sig",
        alg: "ES256",
      },
    };
  } catch {
    return null;
  }
}

/**
 * The document published at `CLIENT_DOCUMENT_PATH` for a site served at
 * `origin` (OAuth Client ID Metadata Document). `scope` is `openid` alone:
 * Tuxery asks for an identifier and nothing else, no name and no email
 * address.
 */
export function clientDocument(origin: string, key: ClientKey) {
  return {
    client_id: `${origin}${CLIENT_DOCUMENT_PATH}`,
    client_name: "Tuxery",
    client_uri: origin,
    logo_uri: `${origin}/favicon.svg`,
    application_type: "web",
    redirect_uris: [`${origin}${CALLBACK_PATH}`],
    grant_types: ["authorization_code"],
    response_types: ["code"],
    scope: "openid",
    token_endpoint_auth_method: "private_key_jwt",
    jwks: { keys: [key.publicJwk] },
  };
}
