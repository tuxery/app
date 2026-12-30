-- Accounts and their sessions. A person is known by the brig·id server they
-- signed in with and the identifier it gives them for Tuxery, together. No
-- name, no email address: Tuxery asks for none.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- The settings saved in the account (JSON, see src/accounts/synced-settings.ts);
  -- NULL until the first save.
  settings TEXT,
  settings_updated_at TEXT,
  UNIQUE (issuer, subject)
);

-- One row per signed-in browser. The cookie holds a random token; only its
-- SHA-256 is kept here, so this table can't be used to sign in as someone.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX sessions_account_id ON sessions (account_id);
CREATE INDEX sessions_expires_at ON sessions (expires_at);
