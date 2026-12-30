// Applies the accounts database's migrations (migrations/accounts/*.sql, in
// name order), each one once: `pnpm accounts:migrate [preview|prod]`.
//
// Without an argument it reads ACCOUNTS_DB_URL / ACCOUNTS_DB_AUTH_TOKEN (a
// local `turso dev` server, see README). `preview` and `prod` read the
// names the hosted databases have in OpenBao: PREVIEW_ACCOUNTS_DB_URL /
// PREVIEW_ACCOUNTS_DB_AUTH_TOKEN and PROD_ACCOUNTS_DB_URL /
// PROD_ACCOUNTS_DB_AUTH_TOKEN. Run it before deploying code that needs a
// new migration.
import { readdirSync, readFileSync } from "node:fs";
import { createClient } from "@libsql/client";

const target = process.argv[2];
if (target !== undefined && target !== "preview" && target !== "prod") {
  console.error("Usage: pnpm accounts:migrate [preview|prod]");
  process.exit(2);
}
const prefix = target ? `${target.toUpperCase()}_` : "";
const url = process.env[`${prefix}ACCOUNTS_DB_URL`];
if (!url) {
  console.error(`Missing in the environment: ${prefix}ACCOUNTS_DB_URL`);
  process.exit(1);
}

const db = createClient({ url, authToken: process.env[`${prefix}ACCOUNTS_DB_AUTH_TOKEN`] });
const directory = new URL("../migrations/accounts/", import.meta.url);

await db.execute(
  `CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`,
);
const applied = new Set(
  (await db.execute(`SELECT name FROM schema_migrations`)).rows.map((row) => String(row.name)),
);
const pending = readdirSync(directory)
  .filter((name) => name.endsWith(".sql") && !applied.has(name))
  .toSorted();

// One after the other, on purpose: a migration may build on the one before.
/* eslint-disable no-await-in-loop */
for (const name of pending) {
  await db.executeMultiple(readFileSync(new URL(name, directory), "utf8"));
  await db.execute({
    sql: `INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)`,
    args: [name, new Date().toISOString()],
  });
  console.log(`applied ${name}`);
}
/* eslint-enable no-await-in-loop */
console.log(pending.length ? "Done." : "Nothing to apply.");
