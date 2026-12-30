import { beforeEach, describe, expect, it } from "vitest";
import { loadClientKey, type ClientKey } from "./client-key";
import { begin, finish, forgetDiscovery, SignInError, type OidcConfig } from "./oidc";
import { createFakeIssuer, type FakeIssuerOptions } from "./testing/fake-issuer";

const ISSUER = "https://id.example";
const ORIGIN = "https://tuxery.store";

async function newClientKey(): Promise<ClientKey> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const key = await loadClientKey(JSON.stringify({ ...jwk, kid: "test-key" }));
  if (!key) throw new Error("test key not loaded");
  return key;
}

async function setup(options: FakeIssuerOptions = {}) {
  const fake = await createFakeIssuer(ISSUER, options);
  const config: OidcConfig = {
    issuer: ISSUER,
    clientId: `${ORIGIN}/oauth-client-metadata.json`,
    redirectUri: `${ORIGIN}/auth/callback/`,
    clientKey: await newClientKey(),
    fetch: (input, init) => fake.handle(new Request(input as RequestInfo, init)),
  };
  return { fake, config };
}

/** Goes to the server's approval page as a browser would, and returns where it sends the person back. */
async function approve(fake: Awaited<ReturnType<typeof createFakeIssuer>>, url: URL): Promise<URL> {
  const response = await fake.handle(new Request(url));
  return new URL(response.headers.get("Location") ?? "");
}

describe("signing in with a brig·id server", () => {
  beforeEach(() => forgetDiscovery());

  it("asks for an identifier and nothing else", async () => {
    const { config } = await setup();
    const { url, transaction } = await begin(config);
    expect(url.origin + url.pathname).toBe(`${ISSUER}/authorize`);
    expect(url.searchParams.get("scope")).toBe("openid");
    expect(url.searchParams.get("client_id")).toBe(config.clientId);
    expect(url.searchParams.get("redirect_uri")).toBe(config.redirectUri);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe(transaction.state);
    expect(url.searchParams.get("nonce")).toBe(transaction.nonce);
  });

  it("returns the server and the identifier it gave, and proves who Tuxery is with its key", async () => {
    const { fake, config } = await setup({ subject: "person-1" });
    const { url, transaction } = await begin(config);
    const identity = await finish(config, await approve(fake, url), transaction);
    expect(identity).toEqual({ issuer: ISSUER, subject: "person-1" });
    const [header] = fake.assertions[0].split(".");
    expect(JSON.parse(atob(header.replace(/-/g, "+").replace(/_/g, "/")))).toMatchObject({
      alg: "ES256",
      kid: "test-key",
    });
  });

  it("says so when the person comes back without signing in", async () => {
    const { fake, config } = await setup({ misbehave: "deny" });
    const { url, transaction } = await begin(config);
    const failure = await finish(config, await approve(fake, url), transaction).catch((e) => e);
    expect(failure).toBeInstanceOf(SignInError);
    expect(failure.kind).toBe("cancelled");
  });

  it("refuses an answer to a sign-in this browser didn't start", async () => {
    const { fake, config } = await setup();
    const { url } = await begin(config);
    const other = await begin(config);
    const failure = await finish(config, await approve(fake, url), other.transaction).catch(
      (e) => e,
    );
    expect(failure).toBeInstanceOf(SignInError);
    expect(failure.kind).toBe("failed");
  });

  it.each(["wrong-nonce", "wrong-issuer", "wrong-audience", "expired", "bad-signature"] as const)(
    "signs nobody in when the server's token has a %s",
    async (misbehave) => {
      const { fake, config } = await setup({ misbehave });
      const { url, transaction } = await begin(config);
      const failure = await finish(config, await approve(fake, url), transaction).catch((e) => e);
      expect(failure).toBeInstanceOf(SignInError);
      expect(failure.kind).toBe("failed");
    },
  );

  it("fails cleanly when the server doesn't describe itself", async () => {
    const { config } = await setup();
    const failure = await begin({
      ...config,
      fetch: async () => new Response("down", { status: 503 }),
    }).catch((e) => e);
    expect(failure).toBeInstanceOf(SignInError);
  });
});
