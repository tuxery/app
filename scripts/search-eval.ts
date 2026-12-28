// Not part of the app: runs the ranked search's SQL against a local catalog
// database file and prints the first results of each query given, so a
// change to `~/search-rank`'s weights can be judged on real data.
//
//   node scripts/search-eval.ts <path to catalog's .turso-state/local.db> "browser" "video editor" ...
import { createClient } from "@libsql/client";
import { buildFtsClause } from "../src/search-fts.ts";
import { buildRankedOrder, FTS_SEARCH_COLUMNS } from "../src/search-rank.ts";

const [file, ...queries] = process.argv.slice(2);
if (!file || queries.length === 0) {
  console.error('usage: node scripts/search-eval.ts <local.db> "query" ...');
  process.exit(1);
}
const db = createClient({ url: `file:${file}` });

for (const query of queries) {
  const { orderBy, orderArgs } = buildRankedOrder(query, FTS_SEARCH_COLUMNS);
  let names: string[] = [];
  let mode = "";
  for (const candidate of ["all", "any"] as const) {
    const fts = buildFtsClause(query, candidate);
    if (!fts) break;
    // eslint-disable-next-line no-await-in-loop
    const result = await db.execute({
      sql: `SELECT name FROM apps_fts WHERE apps_fts MATCH ? ORDER BY ${orderBy} LIMIT 8`,
      args: [fts.match, ...orderArgs],
    });
    names = result.rows.map((row) => String(row.name));
    mode = candidate;
    if (names.length > 0 || fts.words === 1) break;
  }
  console.log(`\n"${query}" (${mode || "too short"})\n   ${names.join(" | ")}`);
}
