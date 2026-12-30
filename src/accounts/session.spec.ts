import { describe, expect, it } from "vitest";
import {
  decodeCookieValue,
  encodeCookieValue,
  EXPIRED_COOKIE_OPTIONS,
  hashSessionToken,
  isSameOrigin,
  newSessionToken,
  SESSION_COOKIE_OPTIONS,
} from "./session";

describe("session tokens", () => {
  it("are long, random and cookie-safe", () => {
    const tokens = new Set(Array.from({ length: 50 }, newSessionToken));
    expect(tokens.size).toBe(50);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("are kept as their SHA-256 only", async () => {
    expect(await hashSessionToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("cookies", () => {
  it("are for this host only, https only, and out of scripts' reach", () => {
    expect(SESSION_COOKIE_OPTIONS).toMatchObject({
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });
  });

  it("are removed with the attributes a __Host- cookie needs to be accepted", () => {
    expect(EXPIRED_COOKIE_OPTIONS).toMatchObject({ path: "/", secure: true, maxAge: 0 });
  });

  it("carry a value as cookie-safe text and read it back", () => {
    const value = { state: 'a"b,c;d', nonce: "é", verifier: "x y" };
    const text = encodeCookieValue(value);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCookieValue(text)).toEqual(value);
  });

  it("read anything else as nothing", () => {
    expect(decodeCookieValue(undefined)).toBeUndefined();
    expect(decodeCookieValue("")).toBeUndefined();
    expect(decodeCookieValue("%%%")).toBeUndefined();
    expect(decodeCookieValue("bm90LWpzb24")).toBeUndefined();
  });
});

describe("isSameOrigin", () => {
  const url = new URL("https://tuxery.store/auth/sign-out/");
  const from = (origin?: string) =>
    new Request(url, { method: "POST", headers: origin ? { Origin: origin } : {} });

  it("lets the site's own pages through and nothing else", () => {
    expect(isSameOrigin(from("https://tuxery.store"), url.origin)).toBe(true);
    expect(isSameOrigin(from("https://evil.example"), url.origin)).toBe(false);
    expect(isSameOrigin(from("https://www.tuxery.store"), url.origin)).toBe(false);
    expect(isSameOrigin(from(), url.origin)).toBe(false);
  });
});
