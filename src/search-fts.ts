// Pure half of /browse's free-text search over catalog's `apps_fts` index,
// split out of `~/catalog` (which needs a database) so the user-input
// handling is unit-tested on its own (search-fts.spec.ts).

/** The shortest word a search acts on: a trigram, the smallest thing `apps_fts` can look up. */
export const SEARCH_MIN_WORD_LENGTH = 3;

const MAX_WORDS = 8;

/**
 * Whether the index can answer for a word, and it is worth asking: at least
 * a trigram long (counted in characters, not UTF-16 units), with a letter or
 * a digit in it. A word of punctuation only (`...`, `---`, `%%%`) names
 * nothing, yet as a trigram it matches every description that happens to
 * contain it.
 */
function isSearchableWord(word: string): boolean {
  return [...word].length >= SEARCH_MIN_WORD_LENGTH && /[\p{L}\p{N}]/u.test(word);
}

/**
 * How a query of several words is matched: `all` keeps the apps that have
 * every word ("video editor" is a video editor), `any` those with at least
 * one. `~/catalog` asks for `all` first and falls back on `any` only when
 * no app has them all.
 */
export type MatchMode = "all" | "any";

/**
 * The free-text condition as a lookup in catalog's `apps_fts` index (an
 * FTS5 table, trigram tokenizer, over id/name/short_description and, since
 * search index version 2, the app's keywords — see `tuxery/catalog`'s
 * `search-index.ts`): the apps with the query's words (`mode`) in one of
 * those fields, as a substring, whatever the case. Its cost grows with the
 * number of matches — see `~/catalog`'s `searchFtsOnly`. `match` is the
 * bare FTS5 query, `where` the same lookup as a condition on `apps`,
 * `words` how many words it looks up.
 *
 * It is the only way a free-text query reaches the database. The alternative
 * for what the index can't look up, a `LIKE '%word%'`, reads every row of
 * `apps` on every request, and Turso bills rows read: so words the index
 * can't answer for (`isSearchableWord`) are left out of the query, and
 * `undefined` — nothing to look up, the caller shows "type at least
 * `SEARCH_MIN_WORD_LENGTH` characters" without querying — when none is left.
 * `%` and `_` are plain text here (they are wildcards to `LIKE` only).
 */
export function buildFtsClause(
  trimmed: string,
  mode: MatchMode = "any",
): { where: string; whereArgs: string[]; match: string; words: number } | undefined {
  const words = trimmed.split(/\s+/).filter(isSearchableWord).slice(0, MAX_WORDS);
  if (words.length === 0) return undefined;
  // Each word quoted as an FTS5 string (inner quotes doubled), so user
  // input is never parsed as FTS5 query syntax (AND/NOT/*/column filters).
  const match = words
    .map((word) => `"${word.replaceAll('"', '""')}"`)
    .join(mode === "all" ? " AND " : " OR ");
  return {
    where: "id IN (SELECT id FROM apps_fts WHERE apps_fts MATCH ?)",
    whereArgs: [match],
    match,
    words: words.length,
  };
}
