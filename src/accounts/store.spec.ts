import { readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { beforeEach, describe, expect, it } from "vitest";
import { createAccountStore, type AccountStore } from "./store";

const SCHEMA = readFileSync(
  new URL("../../migrations/accounts/0001_accounts.sql", import.meta.url),
  "utf8",
);
const NOW = new Date("2026-12-30T10:00:00Z");
const LATER = new Date("2027-01-29T10:00:00Z");
const person = { issuer: "https://helm.brig.id", subject: "abc" };

let store: AccountStore;

beforeEach(async () => {
  const db = createClient({ url: "file::memory:" });
  await db.executeMultiple(SCHEMA);
  store = createAccountStore(db);
});

describe("the accounts database", () => {
  it("gives one account to a person, however often they sign in", async () => {
    const first = await store.findOrCreateAccount(person, NOW);
    expect(await store.findOrCreateAccount(person, LATER)).toBe(first);
  });

  it("tells people apart by server and identifier together", async () => {
    const first = await store.findOrCreateAccount(person, NOW);
    const sameSubjectElsewhere = await store.findOrCreateAccount(
      { issuer: "https://other.example", subject: "abc" },
      NOW,
    );
    const otherSubject = await store.findOrCreateAccount({ ...person, subject: "xyz" }, NOW);
    expect(new Set([first, sameSubjectElsewhere, otherSubject]).size).toBe(3);
  });

  it("finds a session until it expires", async () => {
    const account = await store.findOrCreateAccount(person, NOW);
    await store.createSession(account, "hash-1", NOW, LATER);
    expect(await store.findSession("hash-1", NOW)).toEqual({
      accountId: account,
      signedInAt: NOW.toISOString(),
      settings: null,
    });
    expect(await store.findSession("hash-1", LATER)).toBeNull();
    expect(await store.findSession("unknown", NOW)).toBeNull();
  });

  it("forgets expired sessions when someone signs in", async () => {
    const account = await store.findOrCreateAccount(person, NOW);
    await store.createSession(account, "old", NOW, LATER);
    await store.createSession(account, "new", LATER, new Date("2027-02-28T10:00:00Z"));
    // Asked "as of" before it expired: gone all the same, the row was deleted.
    expect(await store.findSession("old", NOW)).toBeNull();
    expect(await store.findSession("new", LATER)).not.toBeNull();
  });

  it("keeps the settings saved in an account", async () => {
    const account = await store.findOrCreateAccount(person, NOW);
    await store.createSession(account, "hash-1", NOW, LATER);
    await store.saveSettings(account, '{"theme":"dark","formats":{}}', NOW);
    expect((await store.findSession("hash-1", NOW))?.settings).toBe(
      '{"theme":"dark","formats":{}}',
    );
  });

  it("signs one browser out without touching the others", async () => {
    const account = await store.findOrCreateAccount(person, NOW);
    await store.createSession(account, "laptop", NOW, LATER);
    await store.createSession(account, "phone", NOW, LATER);
    await store.deleteSession("laptop");
    expect(await store.findSession("laptop", NOW)).toBeNull();
    expect(await store.findSession("phone", NOW)).not.toBeNull();
  });

  it("deletes an account with its settings and every session, and nobody else's", async () => {
    const account = await store.findOrCreateAccount(person, NOW);
    const other = await store.findOrCreateAccount({ ...person, subject: "xyz" }, NOW);
    await store.createSession(account, "laptop", NOW, LATER);
    await store.createSession(account, "phone", NOW, LATER);
    await store.createSession(other, "theirs", NOW, LATER);
    await store.deleteAccount(account);
    expect(await store.findSession("laptop", NOW)).toBeNull();
    expect(await store.findSession("phone", NOW)).toBeNull();
    expect(await store.findSession("theirs", NOW)).not.toBeNull();
    // Signing in again starts a new, empty account.
    expect(await store.findOrCreateAccount(person, NOW)).not.toBe(account);
  });
});
