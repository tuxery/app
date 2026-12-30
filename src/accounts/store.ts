// The accounts database: a libSQL database of its own, never the catalog's
// (which `tuxery/catalog` owns and can rebuild from git at any time; nothing
// can rebuild an account). Server-only. Its schema is
// `migrations/accounts/`, applied by `pnpm accounts:migrate`. Unit-tested
// against an in-memory database in store.spec.ts.
import { createClient, type Client } from "@libsql/client";
import type { AccountsConfig } from "./config";
import type { Identity } from "./oidc";

export interface Session {
  accountId: string;
  /** When this browser signed in (ISO date-time). */
  signedInAt: string;
  /** The account's saved settings as stored (JSON text), or `null` before the first save. */
  settings: string | null;
}

export interface AccountStore {
  /** The account of the person who just signed in, created at their first sign-in. */
  findOrCreateAccount(identity: Identity, now: Date): Promise<string>;
  /** Records a signed-in browser, and forgets every session that has expired. */
  createSession(accountId: string, tokenHash: string, now: Date, expiresAt: Date): Promise<void>;
  /** The live session with this token, if any. */
  findSession(tokenHash: string, now: Date): Promise<Session | null>;
  deleteSession(tokenHash: string): Promise<void>;
  saveSettings(accountId: string, settings: string, now: Date): Promise<void>;
  /** Removes the account, its settings and every session of it. */
  deleteAccount(accountId: string): Promise<void>;
}

export function createAccountStore(db: Client): AccountStore {
  return {
    async findOrCreateAccount(identity, now) {
      // One statement, so two sign-ins at once can't create two accounts.
      await db.execute({
        sql: `INSERT INTO accounts (id, issuer, subject, created_at) VALUES (?, ?, ?, ?)
              ON CONFLICT (issuer, subject) DO NOTHING`,
        args: [crypto.randomUUID(), identity.issuer, identity.subject, now.toISOString()],
      });
      const found = await db.execute({
        sql: `SELECT id FROM accounts WHERE issuer = ? AND subject = ?`,
        args: [identity.issuer, identity.subject],
      });
      return String(found.rows[0].id);
    },

    async createSession(accountId, tokenHash, now, expiresAt) {
      await db.batch(
        [
          { sql: `DELETE FROM sessions WHERE expires_at <= ?`, args: [now.toISOString()] },
          {
            sql: `INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)`,
            args: [tokenHash, accountId, now.toISOString(), expiresAt.toISOString()],
          },
        ],
        "write",
      );
    },

    async findSession(tokenHash, now) {
      const found = await db.execute({
        sql: `SELECT s.account_id, s.created_at, a.settings
              FROM sessions s JOIN accounts a ON a.id = s.account_id
              WHERE s.token_hash = ? AND s.expires_at > ?`,
        args: [tokenHash, now.toISOString()],
      });
      const row = found.rows[0];
      if (!row) return null;
      return {
        accountId: String(row.account_id),
        signedInAt: String(row.created_at),
        settings: row.settings === null ? null : String(row.settings),
      };
    },

    async deleteSession(tokenHash) {
      await db.execute({ sql: `DELETE FROM sessions WHERE token_hash = ?`, args: [tokenHash] });
    },

    async saveSettings(accountId, settings, now) {
      await db.execute({
        sql: `UPDATE accounts SET settings = ?, settings_updated_at = ? WHERE id = ?`,
        args: [settings, now.toISOString(), accountId],
      });
    },

    async deleteAccount(accountId) {
      await db.batch(
        [
          { sql: `DELETE FROM sessions WHERE account_id = ?`, args: [accountId] },
          { sql: `DELETE FROM accounts WHERE id = ?`, args: [accountId] },
        ],
        "write",
      );
    },
  };
}

// One client per database for the isolate's lifetime, like `~/catalog`'s.
let cached: { url: string; store: AccountStore } | undefined;

export function accountStore(config: AccountsConfig): AccountStore {
  if (cached?.url !== config.databaseUrl) {
    cached = {
      url: config.databaseUrl,
      store: createAccountStore(
        createClient({ url: config.databaseUrl, authToken: config.databaseAuthToken }),
      ),
    };
  }
  return cached.store;
}
