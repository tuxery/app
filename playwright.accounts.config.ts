import { generateKeyPairSync } from "node:crypto";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Sign-in and accounts (e2e-accounts/), on their own dev server: the one
// place the ACCOUNTS_* settings are present, so the main suite keeps
// testing the site as nearly everybody sees it, without accounts. Nothing
// here is real: the brig·id server is scripts/accounts-test-issuer.ts, the
// accounts database a throwaway file, the signing key made for this run.
// No catalog needed either: none of these pages reads it.
const APP_PORT = 5177;
const ISSUER_PORT = 5178;
const DATABASE = join(tmpdir(), "tuxery-accounts-e2e.db");
const ACCOUNTS_DB_URL = `file:${DATABASE}`;

// Playwright loads this file again in each worker: only the first load,
// the one that starts the servers below, may reset the database.
if (!process.env.TEST_WORKER_INDEX) {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(DATABASE + suffix, { force: true });
}

const clientKey = JSON.stringify({
  ...generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }),
  kid: "e2e",
});

export default defineConfig({
  testDir: "./e2e-accounts",
  reporter: "list",
  // One account for the whole suite (the test server signs everyone in as
  // the same person), so its tests run one after the other.
  workers: 1,
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node scripts/accounts-test-issuer.ts ${ISSUER_PORT}`,
      url: `http://127.0.0.1:${ISSUER_PORT}/.well-known/openid-configuration`,
      reuseExistingServer: false,
    },
    {
      command: `node scripts/migrate-accounts.ts && pnpm exec vite --mode ssr --port ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/docs/`,
      reuseExistingServer: false,
      env: {
        TURSO_DB_URL: "",
        ACCOUNTS_DB_URL,
        ACCOUNTS_ISSUER: `http://127.0.0.1:${ISSUER_PORT}`,
        ACCOUNTS_CLIENT_KEY: clientKey,
      },
    },
  ],
});
