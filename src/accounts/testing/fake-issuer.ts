// A stand-in for a brig·id server, for tests only: it answers the four
// requests a sign-in makes (what it publishes about itself, the person's
// approval, the code exchange, its keys) and signs ID tokens with EdDSA, as
// the real one does. `misbehave` makes it send what a real server never
// would, to check that such an answer signs nobody in. No import from the
// app, so a plain Node script can serve it too.

export interface FakeIssuerOptions {
  /** The identifier given to whoever signs in. */
  subject?: string;
  misbehave?:
    | "deny"
    | "wrong-nonce"
    | "wrong-issuer"
    | "wrong-audience"
    | "expired"
    | "bad-signature";
}

interface PendingCode {
  clientId: string;
  redirectUri: string;
  nonce: string;
  challenge: string;
}

const encoder = new TextEncoder();

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export async function createFakeIssuer(issuer: string, options: FakeIssuerOptions = {}) {
  const keys = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const publicJwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const kid = "fake-1";
  const codes = new Map<string, PendingCode>();
  /** The client assertions received at the token endpoint, for tests to inspect. */
  const assertions: string[] = [];

  async function idToken(pending: PendingCode): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const wrong = options.misbehave;
    const header = { alg: "EdDSA", typ: "JWT", kid };
    const payload = {
      iss: wrong === "wrong-issuer" ? "https://elsewhere.example" : issuer,
      sub: options.subject ?? "fake-subject",
      aud: wrong === "wrong-audience" ? "https://another.example/client.json" : pending.clientId,
      nonce: wrong === "wrong-nonce" ? "not-the-nonce" : pending.nonce,
      iat: wrong === "expired" ? now - 7200 : now,
      exp: wrong === "expired" ? now - 3600 : now + 300,
      auth_time: now,
      jti: crypto.randomUUID(),
    };
    const signed = `${base64Url(encoder.encode(JSON.stringify(header)))}.${base64Url(
      encoder.encode(JSON.stringify(payload)),
    )}`;
    const signature = new Uint8Array(
      await crypto.subtle.sign("Ed25519", keys.privateKey, encoder.encode(signed)),
    );
    if (wrong === "bad-signature") signature[0] ^= 0xff;
    return `${signed}.${base64Url(signature)}`;
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/.well-known/openid-configuration") {
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks.json`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        scopes_supported: ["openid"],
        subject_types_supported: ["pairwise"],
        id_token_signing_alg_values_supported: ["EdDSA"],
        token_endpoint_auth_methods_supported: ["private_key_jwt"],
        token_endpoint_auth_signing_alg_values_supported: ["ES256"],
        code_challenge_methods_supported: ["S256"],
        authorization_response_iss_parameter_supported: true,
        client_id_metadata_document_supported: true,
      });
    }
    if (url.pathname === "/jwks.json") {
      return json({ keys: [{ ...publicJwk, kid, use: "sig", alg: "EdDSA" }] });
    }
    if (url.pathname === "/authorize") {
      // The person's approval, given at once: no page, no passkey.
      const asked = url.searchParams;
      const redirectUri = asked.get("redirect_uri") ?? "";
      const back = new URL(redirectUri);
      back.searchParams.set("state", asked.get("state") ?? "");
      back.searchParams.set("iss", issuer);
      if (options.misbehave === "deny") {
        back.searchParams.set("error", "access_denied");
      } else {
        const code = crypto.randomUUID();
        codes.set(code, {
          clientId: asked.get("client_id") ?? "",
          redirectUri,
          nonce: asked.get("nonce") ?? "",
          challenge: asked.get("code_challenge") ?? "",
        });
        back.searchParams.set("code", code);
      }
      return new Response(null, { status: 302, headers: { Location: back.href } });
    }
    if (url.pathname === "/token" && request.method === "POST") {
      const form = new URLSearchParams(await request.text());
      const pending = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      const verifier = form.get("code_verifier") ?? "";
      const challenge = base64Url(
        new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))),
      );
      const assertion = form.get("client_assertion");
      if (!pending || challenge !== pending.challenge || !assertion) {
        return json({ error: "invalid_grant" }, 400);
      }
      assertions.push(assertion);
      return json({
        access_token: "unused",
        token_type: "Bearer",
        id_token: await idToken(pending),
      });
    }
    return new Response("Not found", { status: 404 });
  }

  return { issuer, handle, assertions };
}
