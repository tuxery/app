// Pure half of how /browse's free-text search ranks its matches, on a
// dataset with catalog's search index version 2 (`tuxery/catalog`'s
// `search-index.ts`): unit-tested here, run by `~/catalog`. Which apps match
// is `~/search-fts`.

/** Where the fields the score reads live: `apps_fts` carries its own copy of them, `apps` has them under other names. */
export interface SearchColumns {
  name: string;
  description: string;
  keywords: string;
  prominence: string;
}

/** In catalog's `apps_fts` search index: ranking there reads one row per match. */
export const FTS_SEARCH_COLUMNS: SearchColumns = {
  name: "name",
  description: "short_description",
  keywords: "keywords",
  prominence: "prominence",
};

/** In `apps`, for a search combined with a filter the index doesn't have (category, source, ...). */
export const APPS_SEARCH_COLUMNS: SearchColumns = {
  name: "name",
  description: "short_description",
  keywords: "search_keywords",
  prominence: "search_prominence",
};

const MAX_WORDS = 8;

/**
 * What each signal adds to a match's score. The words typed say which apps
 * are candidates; among them `prominence` (catalog's 0-100 guess of how
 * likely an app is the one meant: usage, ratings, being a desktop app)
 * decides most of the order, which is what puts Firefox above `browsers`
 * and `browserify` for "browser". Only a name equal to the query beats it
 * outright.
 */
export const SEARCH_WEIGHTS = {
  /** The name is the query ("zoom" finds Zoom first, however prominent `zoom-player` is). */
  exactName: 1000,
  /** The query is a term catalog's editors picked this very app for ("photoshop" for GIMP, "office" for LibreOffice). */
  pickedKeyword: 250,
  /** The name starts with the query ("fire" is probably Firefox). */
  namePrefix: 150,
  /** Per word found in the name. */
  nameWord: 100,
  /** More when the word starts the name or one of its words ("office" in "LibreOffice" counts less than in "Office Runner", but both far less than prominence). */
  nameWordStart: 40,
  /** Per word found in the keywords. */
  keywordWord: 60,
  /** Per word found in the short description. */
  descriptionWord: 30,
  /** Per point of prominence (0-100). */
  prominence: 5,
} as const;

/** How catalog writes a term picked for one app in its keywords (its `pickedKeyword`): pinned by store-contract.json's `searchIndex.pickedKeyword`. */
export function pickedKeyword(term: string): string {
  return `[${term}]`;
}

/**
 * The `ORDER BY` of a ranked search and its arguments, in order: the score
 * described by `SEARCH_WEIGHTS`, best first, then the name. Every word of
 * the query counts, the ones too short to be looked up included ("obs qt"
 * finds what matches "obs" and puts the apps that also mention "qt" first).
 * These `LIKE`s run on the rows that already matched, so they read no row of
 * their own; `%` and `_` in a word are wildcards there, which only makes
 * the score a little generous.
 */
export function buildRankedOrder(
  trimmed: string,
  columns: SearchColumns,
): { orderBy: string; orderArgs: string[] } {
  const { name, description, keywords, prominence } = columns;
  const weights = SEARCH_WEIGHTS;
  const words = trimmed.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  const parts = [
    `(CASE WHEN ${name} = ? COLLATE NOCASE THEN ${weights.exactName} ELSE 0 END)`,
    `(CASE WHEN ${name} LIKE ? THEN ${weights.namePrefix} ELSE 0 END)`,
    `(CASE WHEN ${keywords} LIKE ? THEN ${weights.pickedKeyword} ELSE 0 END)`,
  ];
  const orderArgs = [trimmed, `${trimmed}%`, `%${pickedKeyword(trimmed)}%`];
  for (const word of words) {
    parts.push(
      `(CASE WHEN ${name} LIKE ? THEN ${weights.nameWord} ELSE 0 END)`,
      `(CASE WHEN ' ' || ${name} LIKE ? THEN ${weights.nameWordStart} ELSE 0 END)`,
      `(CASE WHEN ${keywords} LIKE ? THEN ${weights.keywordWord} ELSE 0 END)`,
      `(CASE WHEN ${description} LIKE ? THEN ${weights.descriptionWord} ELSE 0 END)`,
    );
    orderArgs.push(`%${word}%`, `% ${word}%`, `%${word}%`, `%${word}%`);
  }
  parts.push(`COALESCE(${prominence}, 0) * ${weights.prominence}`);
  return { orderBy: `(${parts.join(" + ")}) DESC, ${name} ASC`, orderArgs };
}
