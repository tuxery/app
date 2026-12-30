import { describe, expect, it } from "vitest";
import { accountsConfig, DEFAULT_ISSUER, isAccountsHost } from "./config";

const env = { ACCOUNTS_DB_URL: "libsql://accounts.example", ACCOUNTS_CLIENT_KEY: "{}" };

describe("isAccountsHost", () => {
  it("accepts the site, its Previews and this machine, nothing else", () => {
    expect(isAccountsHost("tuxery.store")).toBe(true);
    expect(isAccountsHost("pr-12.preview.tuxery.store")).toBe(true);
    expect(isAccountsHost("localhost")).toBe(true);
    expect(isAccountsHost("127.0.0.1")).toBe(true);
    expect(isAccountsHost("www.tuxery.store")).toBe(false);
    expect(isAccountsHost("tuxery-web.example.workers.dev")).toBe(false);
    expect(isAccountsHost("preview.tuxery.store.elsewhere.example")).toBe(false);
  });
});

describe("accountsConfig", () => {
  it("names production by the one address that must never change", () => {
    const config = accountsConfig(env, new URL("https://tuxery.store/settings/?tab=display"));
    expect(config).toMatchObject({
      issuer: DEFAULT_ISSUER,
      clientId: "https://tuxery.store/oauth-client-metadata.json",
      redirectUri: "https://tuxery.store/auth/callback/",
      origin: "https://tuxery.store",
    });
  });

  it("never names the site by an http address, however the request came", () => {
    const config = accountsConfig(env, new URL("http://tuxery.store/auth/sign-in/"));
    expect(config?.clientId).toBe("https://tuxery.store/oauth-client-metadata.json");
    expect(config?.origin).toBe("https://tuxery.store");
  });

  it("gives each Preview and a local server their own address", () => {
    expect(accountsConfig(env, new URL("https://pr-12.preview.tuxery.store/"))?.clientId).toBe(
      "https://pr-12.preview.tuxery.store/oauth-client-metadata.json",
    );
    expect(accountsConfig(env, new URL("http://localhost:5173/"))?.redirectUri).toBe(
      "http://localhost:5173/auth/callback/",
    );
  });

  it("is off without the database or the key, and on a host that isn't the site's", () => {
    const url = new URL("https://tuxery.store/");
    expect(accountsConfig({}, url)).toBeNull();
    expect(accountsConfig({ ACCOUNTS_DB_URL: env.ACCOUNTS_DB_URL }, url)).toBeNull();
    expect(accountsConfig({ ACCOUNTS_CLIENT_KEY: "{}" }, url)).toBeNull();
    expect(accountsConfig(env, new URL("https://tuxery-web.example.workers.dev/"))).toBeNull();
  });

  it("signs in with the project's own brig·id server unless told otherwise", () => {
    const url = new URL("https://tuxery.store/");
    expect(accountsConfig({ ...env, ACCOUNTS_ISSUER: "https://other.example" }, url)?.issuer).toBe(
      "https://other.example",
    );
  });
});
