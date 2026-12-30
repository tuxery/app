import { describe, expect, it } from "vitest";
import { clientDocument, loadClientKey } from "./client-key";
import { accountsConfig, DEFAULT_ISSUER, isAccountsHost } from "./config";

async function privateJwk(extra: Record<string, unknown> = { kid: "k1" }) {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  return { ...(await crypto.subtle.exportKey("jwk", pair.privateKey)), ...extra };
}

describe("loadClientKey", () => {
  it("reads a P-256 private key and publishes only its public half", async () => {
    const jwk = await privateJwk();
    const key = await loadClientKey(JSON.stringify(jwk));
    expect(key?.kid).toBe("k1");
    expect(key?.publicJwk).toEqual({
      kty: "EC",
      crv: "P-256",
      x: jwk.x,
      y: jwk.y,
      kid: "k1",
      use: "sig",
      alg: "ES256",
    });
    expect(JSON.stringify(key?.publicJwk)).not.toContain(jwk.d as string);
  });

  it("refuses anything else", async () => {
    const jwk = await privateJwk();
    expect(await loadClientKey("not json")).toBeNull();
    expect(await loadClientKey("null")).toBeNull();
    expect(await loadClientKey(JSON.stringify({ ...jwk, d: undefined }))).toBeNull();
    expect(await loadClientKey(JSON.stringify({ ...jwk, kid: undefined }))).toBeNull();
    expect(await loadClientKey(JSON.stringify({ ...jwk, crv: "P-384" }))).toBeNull();
  });
});

describe("clientDocument", () => {
  it("describes the site at its own address, asking for an identifier only", async () => {
    const key = await loadClientKey(JSON.stringify(await privateJwk()));
    const document = clientDocument("https://tuxery.store", key!);
    expect(document).toMatchObject({
      client_id: "https://tuxery.store/oauth-client-metadata.json",
      client_name: "Tuxery",
      redirect_uris: ["https://tuxery.store/auth/callback/"],
      scope: "openid",
      token_endpoint_auth_method: "private_key_jwt",
      jwks: { keys: [key!.publicJwk] },
    });
    expect(document).not.toHaveProperty("brigid_attributes");
  });
});

describe("accountsConfig", () => {
  const env = { ACCOUNTS_DB_URL: "libsql://accounts.example", ACCOUNTS_CLIENT_KEY: "{}" };

  it("is off without a database or a key", () => {
    const url = new URL("https://tuxery.store/account/");
    expect(accountsConfig({}, url)).toBeNull();
    expect(accountsConfig({ ACCOUNTS_DB_URL: env.ACCOUNTS_DB_URL }, url)).toBeNull();
    expect(accountsConfig({ ACCOUNTS_CLIENT_KEY: "{}" }, url)).toBeNull();
  });

  it("names the site by the address it is served at", () => {
    expect(accountsConfig(env, new URL("https://tuxery.store/account/?x=1"))).toMatchObject({
      issuer: DEFAULT_ISSUER,
      origin: "https://tuxery.store",
      clientId: "https://tuxery.store/oauth-client-metadata.json",
      redirectUri: "https://tuxery.store/auth/callback/",
    });
    expect(accountsConfig(env, new URL("https://pr-12.preview.tuxery.store/"))?.clientId).toBe(
      "https://pr-12.preview.tuxery.store/oauth-client-metadata.json",
    );
  });

  it("is off on a host that isn't the site's", () => {
    expect(accountsConfig(env, new URL("https://tuxery-web.someone.workers.dev/"))).toBeNull();
    expect(isAccountsHost("www.tuxery.store")).toBe(false);
    expect(isAccountsHost("tuxery.store.evil.example")).toBe(false);
    expect(isAccountsHost("localhost")).toBe(true);
  });
});
