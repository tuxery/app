import { isNullish } from "helpers4/guard";
import { createClient, type Client } from "@libsql/client";
import { parseSourceTerms, SOURCE_TERMS_META_KEY, type SourceTerms } from "./source-terms";
import { parseRating, toSummary, type Row } from "./app-summary";
import { httpLinks, httpUrl, httpUrls } from "./safe-url";
import { BUILD_INFO_META_KEY, parseBuildInfo } from "./build-info";
import { HOME_LISTINGS } from "./home-rows";
import {
  ALL_PACKAGE_SOURCE_IDS,
  BROWSE_PAGE_SIZE,
  AGE_BRACKETS,
  EMPTY_STATS,
  type AgeFilter,
  type AppSummary,
  type BrowseResult,
  type CatalogApp,
  type CatalogStats,
  type PackageSourceId,
  type SourcedPackage,
} from "~/catalog-types";
import {
  BROWSE_KEYS_META_KEY,
  ageCountKey,
  ageIdsChunkKey,
  chunkIndexesFor,
  countKey,
  freeCountKey,
  metaValue,
  pageRange,
  parseBrowseKeys,
  readPinned,
  sliceFromChunks,
  sourceIdsChunkKey,
  categoryIdsChunkKey,
  subcategoryCountKey,
  subcategoryCountsKey,
  subcategoryIdsChunkKey,
  type BrowseKeys,
} from "~/browse-keys";
import { noteQueryFailure } from "~/catalog-status";
import { normalizeBrowseOptions, toPageIndex } from "~/browse-page";
import { buildFtsClause, type MatchMode } from "~/search-fts";
import {
  APPS_SEARCH_COLUMNS,
  buildRankedOrder,
  FTS_SEARCH_COLUMNS,
  type SearchColumns,
} from "~/search-rank";
import { closestQuery, parseSuggestEntries, type SuggestEntry } from "~/search-suggest";
import type { ServerEnv } from "~/server-env";
import { createTtlCache } from "~/ttl-cache";
import { findAppSitemapPart, type CategorySize } from "~/sitemap";

// Server-only half of the catalog layer — everything here touches the DB
// (`@libsql/client`, a Node-only driver), so it must only ever be referenced
// inside a routeLoader$/RequestHandler `$` callback. Pure types/constants
// safe to import from client-rendered components live in `~/catalog-types`
// instead — see that file's header comment for why the split exists.

// A single reused client for the process's lifetime — cheap for the HTTP
// transport this always uses (a local `turso dev` server or the real
// hosted DB, never a local file), no connection pool to manage.
let client: Client | null | undefined;

/** `undefined` TURSO_DB_URL (e.g. catalog's `pnpm serve` never ran) degrades to an empty catalog rather than throwing. */
function getClient(env: ServerEnv): Client | null {
  if (client !== undefined) return client;
  const url = env.TURSO_DB_URL;
  client = url ? createClient({ url, authToken: env.TURSO_DB_AUTH_TOKEN }) : null;
  return client;
}

/**
 * Whether the database answers, as `isCatalogAvailable` last saw it — per
 * isolate, rechecked after `HEALTH_TTL_MS`. A failed catalog query drops
 * the verdict (`onQueryFailure`), so the next request checks again: an
 * outage is noticed without waiting for the TTL, and a query that failed
 * on its own (the database still answers `SELECT 1`) takes nothing down.
 */
let health: { available: boolean; checkedAt: number } | undefined;
const HEALTH_TTL_MS = 30 * 1000;

function onQueryFailure(): void {
  health = undefined;
  noteQueryFailure();
}

/**
 * Whether the catalog database can be reached, for the root layout to
 * decide — before any page loader runs — whether to show the outage
 * message and answer 503 uncached. A `SELECT 1` (no table, so no rows read
 * against the Turso quota), at most once per `HEALTH_TTL_MS` per isolate;
 * no `TURSO_DB_URL` at all counts as unavailable.
 */
export async function isCatalogAvailable(env: ServerEnv): Promise<boolean> {
  if (health && Date.now() - health.checkedAt < HEALTH_TTL_MS) return health.available;
  const db = getClient(env);
  let available = false;
  if (db) {
    try {
      await db.execute("SELECT 1");
      available = true;
    } catch (error) {
      console.error("[catalog] health check failed:", error);
    }
  }
  health = { available, checkedAt: Date.now() };
  return available;
}

/** A reachable-but-not-actually-running local `turso dev` server (connection refused, etc.) degrades the same way as no TURSO_DB_URL at all, rather than 500ing the page — and the failure is recorded (see `onQueryFailure`), so the fallback is never cached as the real answer. */
async function safely<T>(fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.error("[catalog] query failed, degrading to empty:", error);
    onQueryFailure();
    return fallback;
  }
}

const LISTING_CACHE_TTL_MS = 10 * 60 * 1000;
// Far above what the pages ask for in ten minutes (the homepage's rows, a
// store's, the categories, the /browse pages people really open), and small
// enough that requests for made-up categories or page numbers can't fill
// the isolate's memory: at ~30 KB for a /browse page, about 10 MB at most.
const LISTING_CACHE_MAX_ENTRIES = 300;
const listingCache = createTtlCache<unknown>(LISTING_CACHE_MAX_ENTRIES, LISTING_CACHE_TTL_MS);

/**
 * Caches a listing/aggregate query in memory for `LISTING_CACHE_TTL_MS`,
 * keyed by whatever the caller passes (function name + its filter args) —
 * these only change when catalog republishes (manual, infrequent today),
 * so redoing the same query on every single request in between is pure
 * waste. Real motivation, not speculative: this exact class of query (13
 * of them, fired by the homepage alone) was unindexed until 2026-09-03
 * and burned through Turso's entire 500M-row monthly quota in 3 days —
 * indexes fix the per-query cost, this fixes the redundant-repeat cost on
 * top of that. Subsumes `safely()` for these callers rather than wrapping
 * it: a failed fetch must never get cached (that would extend a real
 * outage's visible impact for the rest of the TTL), so this only ever
 * writes the cache on success, same "degrade to fallback, log the error"
 * behavior as `safely()` on failure. Per-isolate only, like this file's
 * own `client` singleton and `~/unsplash`'s photo cache — doesn't survive
 * a cold start or spread across isolates, but free on every request a
 * warm one serves in between. Bounded (`~/ttl-cache`): some keys carry
 * what the request asked for.
 */
async function cachedListing<T>(key: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  const cached = listingCache.get(key);
  if (cached) return cached.value as T;

  try {
    const value = await fn();
    listingCache.set(key, value);
    return value;
  } catch (error) {
    console.error("[catalog] query failed, degrading to empty:", error);
    onQueryFailure();
    return fallback;
  }
}

function str(value: unknown): string | undefined {
  return isNullish(value) ? undefined : (value as string);
}

function num(value: unknown): number | undefined {
  return isNullish(value) ? undefined : (value as number);
}

function bool(value: unknown): boolean | undefined {
  return isNullish(value) ? undefined : Boolean(value);
}

function json<T>(value: unknown): T | undefined {
  return isNullish(value) ? undefined : (JSON.parse(value as string) as T);
}

/** Catalog's age bracket column — pinned by store-contract.json's `ageBrackets.column`. */
export const AGE_BRACKET_COLUMN = "age_bracket";

/** The age bracket column as one of `AGE_BRACKETS`; `undefined` when NULL, absent (older dataset) or anything else. */
function parseAgeBracket(value: unknown): CatalogApp["ageBracket"] {
  return AGE_BRACKETS.find((bracket) => bracket === value);
}

/** The catalog's free/proprietary verdict: `unknown` for a NULL column, `undefined` when the column doesn't exist yet (older dataset). */
function parseLicenseKind(row: Row): CatalogApp["licenseKind"] {
  if (!("license_kind" in row)) return undefined;
  return row.license_kind === "free" || row.license_kind === "proprietary"
    ? row.license_kind
    : "unknown";
}

/**
 * The screenshots' origin column as one of its two shapes, the page kept
 * only as a web link (it ends up in an `href`); `undefined` when NULL,
 * absent (older dataset) or anything else.
 */
function parseScreenshotsOrigin(value: unknown): CatalogApp["screenshotsOrigin"] {
  const origin = json<{ source?: unknown; page?: unknown; automatic?: unknown }>(value);
  if (typeof origin !== "object" || origin === null) return undefined;
  if (typeof origin.source === "string" && origin.source) return { source: origin.source };
  const page = httpUrl(origin.page);
  if (!page) return undefined;
  return origin.automatic === true ? { page, automatic: true } : { page };
}

/** A package with its `homepage` kept only as a web link (see `toCatalogApp`). */
function withWebHomepage(pkg: SourcedPackage): SourcedPackage {
  return pkg.homepage === undefined ? pkg : { ...pkg, homepage: httpUrl(pkg.homepage) };
}

/**
 * A full `apps` row as the app page reads it. Every URL in it that a page
 * puts in an `href` or a `src` — the homepage, the project's links, the
 * icon, screenshots and videos, each package's own homepage — goes through
 * `~/safe-url` here, so no page can be handed anything but an http(s) one:
 * the sources publish these as free text.
 */
export function toCatalogApp(row: Row): CatalogApp {
  return {
    id: row.id as string,
    name: row.name as string,
    shortDescription: row.short_description as string,
    longDescription: str(row.long_description),
    homepage: httpUrl(row.homepage),
    kind: row.kind === "gui" ? "gui" : undefined,
    contentType: row.content_type === "game" ? "game" : undefined,
    category: row.category as string,
    subcategory: (row.subcategory as string | null | undefined) ?? undefined,
    developer: str(row.developer),
    publisher: str(row.publisher),
    license: str(row.license),
    licenseSpdx: str(row.license_spdx),
    licenseKind: parseLicenseKind(row),
    lastUpdated: str(row.last_updated),
    installsTotal: num(row.installs_total),
    installsLast7Days: num(row.installs_last_7_days),
    installsLastMonth: num(row.installs_last_month),
    installsDaily: json(row.installs_daily_json),
    dataConfidence: json(row.data_confidence_json),
    iconUrl: httpUrl(row.icon_url),
    approxSizeBytes: num(row.approx_size_bytes),
    changelog: str(row.changelog),
    requirements: str(row.requirements),
    rating: parseRating(row),
    aiFeatures: bool(row.ai_features),
    inAppPurchases: bool(row.in_app_purchases),
    gdprCompliant: bool(row.gdpr_compliant),
    ageRating: isNullish(row.age_rating_system)
      ? undefined
      : { system: row.age_rating_system as string, value: row.age_rating_value as string },
    // Only ever one of the brackets: anything else reads as no column.
    ageBracket: parseAgeBracket(row[AGE_BRACKET_COLUMN]),
    popularity: num(row.popularity),
    languages: json(row.languages_json),
    screenshots: httpUrls(json(row.screenshots_json)),
    screenshotsOrigin: parseScreenshotsOrigin(row.screenshots_origin_json),
    links: httpLinks(json<CatalogApp["links"]>(row.links_json)),
    releases: json(row.releases_json),
    videos: httpUrls(json(row.videos_json)),
    reviews: json(row.reviews_json),
    features: json(row.features_json),
    permissions: json(row.permissions_json),
    brandColors: json(row.brand_colors_json),
    kudos: json(row.kudos_json),
    editorialTags: json(row.editorial_tags_json),
    storeCollections: json(row.store_collections_json),
    suite: json(row.suite_json),
    compatibilityWarnings: json(row.compat_warnings_json),
    packages: (json<SourcedPackage[]>(row.packages_json) ?? []).map(withWebHomepage),
    // Absent columns on a dataset published before product families read
    // as `undefined`, like any other empty column.
    companions: json(row.companions_json),
    companionCounts: json(row.companion_counts_json),
    relations: json(row.relations_json),
  };
}

/** The columns of a summary row, also those of catalog's pre-rendered `listingRows:*` rows — pinned by store-contract.json. */
export const SUMMARY_COLUMNS =
  "id, name, short_description, icon_url, kind, content_type, category, rating_average, rating_count, packages_json";

/**
 * "cli" is best-effort, not positive-evidence like the rest of this file's
 * signals: `kind` only ever confirms "gui" (see `~/catalog-types`'s doc
 * comment), so "cli" here really means "not confirmed gui" — which still
 * includes plenty of real GUI apps the catalog just hasn't detected yet
 * (most of AUR/Arch, in particular — see the catalog repo's own
 * filter-effectiveness notes). Deliberately approximate anyway, per
 * explicit product direction: ship an imperfect split now, refine the
 * underlying signal later, rather than block the filter on it.
 */
export type InterfaceFilter = "all" | "gui" | "cli";

/**
 * "game" is real positive evidence (`contentType`, see `~/catalog-types`'s
 * doc comment) — "app" is just its complement (everything not confirmed a
 * game), same as `category` itself always being set now (see
 * `CatalogApp.category`'s doc comment on the catalog side): no more
 * "utility" — that used to be a client-side guess (a hardcoded category-
 * name list) layered on top of an already best-effort split, folded away
 * now that catalog's own taxonomy scopes categories by app/game directly
 * (Utilities is just one ordinary category among many, same as every
 * real app store researched treats it — see the categories board card).
 *
 * Every `typeFilter === "app"` query below filters `content_type IS NULL`,
 * not `content_type IS NOT 'game'` — same set of rows (catalog's
 * `AppRecord.contentType` is only ever written as "game" or left
 * unset/NULL, see `tuxery/catalog`'s `turso-client.ts`), but SQLite can
 * use `idx_apps_content_type*` for an equality/NULL check where it can't
 * for a negation. Real cost, found live via Turso's query stats
 * 2026-09-04: despite the indexes landing 2026-09-03, `content_type IS
 * NOT 'game'` was still a full ~168k-row scan on every cache miss.
 */
export type TypeFilter = "all" | "game" | "app";

export type SortOption = "relevance" | "name-asc" | "name-desc";

/**
 * How a free-text search's matches were ranked before catalog's search
 * index version 2, and still are on a dataset published before it (see
 * `searchIndexVersion`; `~/search-rank` is the ranking since). Scores an exact name match highest,
 * then a name that starts with the query, then per-word name/description
 * hits — length-normalized (matched words as a fraction of the name's own
 * length), so a short, close match like "Zen" outranks a long compound name
 * that happens to contain the same words (e.g. "zen-browser-bitwarden", a
 * real Zen browser *extension* package — matches both "zen" and "browser"
 * too, but shouldn't outrank the browser itself). Plain flat per-word
 * points were tried first and verified live to get this backwards — every
 * "zen-browser-*" extension outscored "Zen" itself on "zen browser" since
 * they literally contain both query words and "Zen"'s own description
 * doesn't contain the substring "browser" at all (only "browse"), just one
 * "zen" hit.
 *
 * Every word of the query counts here, the ones too short to be looked up
 * included ("obs qt" finds what matches "obs" and puts the names that also
 * contain "qt" first). These `LIKE`s are evaluated on the rows that already
 * matched, so they read no row of their own. No query: alphabetical.
 */
function buildSearchOrder(trimmed: string): { orderBy: string; orderArgs: string[] } {
  if (!trimmed) return { orderBy: "name ASC", orderArgs: [] };

  const words = trimmed.split(/\s+/).filter(Boolean).slice(0, 8);
  const scoreParts = ["(CASE WHEN name = ? COLLATE NOCASE THEN 1000 ELSE 0 END)"];
  const orderArgs = [trimmed];
  scoreParts.push("(CASE WHEN name LIKE ? THEN 200 ELSE 0 END)");
  orderArgs.push(`${trimmed}%`);
  for (const word of words) {
    scoreParts.push("(CASE WHEN name LIKE ? THEN (300.0 / LENGTH(name)) ELSE 0 END)");
    orderArgs.push(`%${word}%`);
    scoreParts.push(
      "(CASE WHEN short_description LIKE ? THEN (50.0 / LENGTH(short_description)) ELSE 0 END)",
    );
    orderArgs.push(`%${word}%`);
  }
  return { orderBy: `(${scoreParts.join(" + ")}) DESC, name ASC`, orderArgs };
}

function sortClause(sort: SortOption, searchOrderBy: string): string {
  if (sort === "name-asc") return "name ASC";
  if (sort === "name-desc") return "name DESC";
  return searchOrderBy;
}

/**
 * Paginated listing for the /browse page. With no free-text query, the
 * total comes from a precomputed count (every combination of the bounded
 * filters — interface, type, category, source — is written to `meta` at
 * publish time), and a source-only page also comes from a precomputed,
 * chunked id list instead of a `packages_json LIKE` scan; see
 * `readPrecomputedBrowse`. A dataset published before those keys existed, or
 * any failure reading them, falls back to the live queries below, which
 * stay correct (just expensive).
 *
 * A free-text query is only ever answered through the `apps_fts` index
 * (`~/search-fts`), never by a `LIKE` scan of `apps`: a query with no word
 * the index can look up gets an empty result flagged `queryTooShort`,
 * without a search. A dataset without `apps_fts` (none has been published
 * since 2026-10-04, and catalog swaps the index in together with `apps`)
 * fails the search like any other query error — empty, logged, never
 * cached — rather than falling back to that scan.
 */
// The current generation of catalog's precomputed browse keys, cached per
// isolate like `cachedListing`. Only a starting guess: `readPinned` verifies
// it against the database inside the same read transaction as every read.
let browseKeysCache: { keys: BrowseKeys | undefined; expiresAt: number } | undefined;

function rememberBrowseKeys(keys: BrowseKeys | undefined): BrowseKeys | undefined {
  browseKeysCache = { keys, expiresAt: Date.now() + LISTING_CACHE_TTL_MS };
  return keys;
}

async function currentBrowseKeys(db: Client): Promise<BrowseKeys | undefined> {
  if (browseKeysCache && browseKeysCache.expiresAt > Date.now()) return browseKeysCache.keys;
  const result = await db.execute({
    sql: `SELECT value FROM meta WHERE key = ?`,
    args: [BROWSE_KEYS_META_KEY],
  });
  return rememberBrowseKeys(parseBrowseKeys(result.rows[0]?.value));
}

interface PrecomputedBrowse {
  total: number;
  /** The page's app ids, in display order — only for a source-only listing; otherwise the page still comes from a live query. */
  ids?: string[];
}

/**
 * Reads what catalog's `publish()` precomputed for a /browse request (see
 * `tuxery/catalog#22` and `#23`) instead of `COUNT(*)`-ing, and for a
 * source-only listing instead of scanning `packages_json` — together
 * ~337k rows read per uncached page before (docs/turso-quota.md in
 * catalog), now 2-3 `meta` rows. Returns `undefined` — caller runs its live
 * queries — when the dataset has no browse keys, or the keys don't add up.
 *
 * A key that doesn't exist reads as 0 (empty combinations aren't written),
 * which is only sound while the generation the key was built from is still
 * the live one: a republish deletes the old generation's rows. So every
 * read goes through `readPinned`, which checks the generation in the same
 * snapshot, and a stale one is retried once against the new generation.
 */
async function readPrecomputedBrowse(
  db: Client,
  filters: {
    interfaceFilter: InterfaceFilter;
    typeFilter: TypeFilter;
    category?: string;
    subcategory?: string;
    source?: PackageSourceId;
    license?: "free";
    age?: AgeFilter;
    sort: SortOption;
    offset: number;
  },
): Promise<PrecomputedBrowse | undefined> {
  let keys = await currentBrowseKeys(db);
  const { category, subcategory } = filters;
  // A subcategory is counted under every filter but source; with a source
  // it counts live (one category's rows at most).
  if (subcategory !== undefined && (!keys?.subcategories || filters.source !== undefined)) {
    return undefined;
  }
  // An older generation has no free-only counts: count live instead.
  if (filters.license === "free" && !keys?.freeCounts) return undefined;
  // Nor age counts; and catalog doesn't key an age with both a source and
  // a category (rarely combined, ~31k more keys): those count live,
  // through the category's index.
  if (
    filters.age !== undefined &&
    (!keys?.ageFilter || (filters.source !== undefined && filters.category !== undefined))
  ) {
    return undefined;
  }
  for (let attempt = 0; attempt < 2 && keys; attempt++) {
    // Sequential on purpose: a retry only happens after the previous
    // attempt found the generation stale, and its keys depend on that.
    // eslint-disable-next-line no-await-in-loop
    const count = await readPinned(db, keys.generation, [
      {
        sql: `SELECT value FROM meta WHERE key = ?`,
        args: [
          subcategory !== undefined && category !== undefined
            ? subcategoryCountKey(
                keys.generation,
                filters.interfaceFilter,
                filters.typeFilter,
                filters.license,
                filters.age,
                category,
                subcategory,
              )
            : filters.age === undefined
              ? (filters.license === "free" ? freeCountKey : countKey)(
                  keys.generation,
                  filters.interfaceFilter,
                  filters.typeFilter,
                  filters.source,
                  filters.category,
                )
              : ageCountKey(
                  keys.generation,
                  filters.age,
                  filters.license,
                  filters.interfaceFilter,
                  filters.typeFilter,
                  filters.source,
                  filters.category,
                ),
        ],
      },
    ]);
    if (count.kind === "stale") {
      keys = rememberBrowseKeys(count.keys);
      continue;
    }
    const total = Number(metaValue(count.results[0]) ?? 0);

    // Precomputed id lists exist for the single-dimension source filter
    // (every link into a store/distro page is `/browse/?source=X`), in
    // its default order the single-dimension category filter (every
    // link into a category is `/browse/?category=X`), and an age with or
    // without a type (`/browse/?age=7&type=game`: the rated products are
    // ~4% of the catalog, a live page walks the name index past the
    // rest); any other combination lists live, with just the count
    // precomputed.
    const singleFilter =
      !filters.license && filters.interfaceFilter === "all" && filters.age === undefined;
    const sourceOnly =
      singleFilter &&
      filters.typeFilter === "all" &&
      filters.source !== undefined &&
      !filters.category;
    // "Popular first", catalog's `byPopularFirst` order; A-Z and Z-A list live.
    const categoryOnly =
      singleFilter &&
      filters.typeFilter === "all" &&
      filters.category !== undefined &&
      filters.source === undefined &&
      filters.sort === "relevance" &&
      keys.categoryIds === true;
    const subcategoryOnly = categoryOnly && subcategory !== undefined;
    const age = filters.age;
    const ageOnly =
      age !== undefined &&
      !filters.license &&
      filters.interfaceFilter === "all" &&
      filters.source === undefined &&
      filters.category === undefined;
    if (!sourceOnly && !categoryOnly && !ageOnly) return { total };
    // Without the generation's subcategory lists, a subcategory page lists live.
    if (subcategory !== undefined && !subcategoryOnly) return { total };

    // Source and age lists are `name ASC`: Z-A reads them from the end.
    const descending = !categoryOnly && filters.sort === "name-desc";
    const { start, end } = pageRange(filters.offset, BROWSE_PAGE_SIZE, total, descending);
    const indexes = chunkIndexesFor(start, end, keys.sourceIdsChunkSize);
    if (indexes.length === 0) return { total, ids: [] };
    const chunkKey = (generation: string, index: number) => {
      if (ageOnly) return ageIdsChunkKey(generation, age, filters.typeFilter, index);
      if (subcategoryOnly) {
        return subcategoryIdsChunkKey(generation, index, category ?? "", subcategory);
      }
      return sourceOnly
        ? sourceIdsChunkKey(generation, filters.source ?? "", index)
        : categoryIdsChunkKey(generation, index, filters.category ?? "");
    };

    // eslint-disable-next-line no-await-in-loop
    const chunkRows = await readPinned(
      db,
      keys.generation,
      indexes.map((index) => ({
        sql: `SELECT value FROM meta WHERE key = ?`,
        args: [chunkKey(keys?.generation ?? "", index)],
      })),
    );
    if (chunkRows.kind === "stale") {
      keys = rememberBrowseKeys(chunkRows.keys);
      continue;
    }
    const chunks = new Map(
      indexes.map((index, i) => [
        index,
        JSON.parse(metaValue(chunkRows.results[i]) ?? "[]") as string[],
      ]),
    );
    const ids = sliceFromChunks(chunks, start, end, keys.sourceIdsChunkSize);
    // Catalog writes every chunk before it publishes the generation, so a
    // short page can only mean something is off: list live instead.
    if (ids.length !== end - start) return undefined;
    // `ids` is a fresh array from sliceFromChunks, safe to reverse in place
    // (toReversed() needs ES2023, past this repo's lib target).
    // eslint-disable-next-line unicorn/no-array-reverse
    return { total, ids: descending ? ids.reverse() : ids };
  }
  return undefined;
}

/** Above this many matches, a search reports "{SEARCH_COUNT_CAP}+" instead of counting every one — see `searchFtsOnly`. */
const SEARCH_COUNT_CAP = 1000;

/**
 * A free-text search with no other filter, answered from `apps_fts` alone
 * until the page is known. Each step reads one row per match at most, so a
 * search can never cost more than the two full scans of `apps` it replaced:
 *
 * - Ranks inside `apps_fts` — it carries the `name` and `short_description`
 *   `buildSearchOrder`'s score reads — then fetches only the page's apps.
 *   Ranking `apps` rows matched through `id IN (...)` instead read ~4 rows
 *   per match; this reads ~2 (preview, 2026-10-04: `lib`, 13,455 matches,
 *   53,820 → 26,910 rows read).
 * - Counts at most `SEARCH_COUNT_CAP` + 1 matches (`totalCapped` past that,
 *   shown as "1,000+"): an exact count read one row per match, ~93k for a
 *   broad trigram like `man`, which made such searches cost more than two
 *   full scans of `apps` (464,795 vs 343,666 rows read on preview).
 *
 * Any other filter (category, source, ...) lives on `apps`, so combined
 * searches keep the `id IN (...)` path in `browseApps`.
 */
async function searchFtsOnly(
  db: Client,
  match: string,
  orderBy: string,
  orderArgs: string[],
  offset: number,
  countTotal: boolean,
): Promise<BrowseResult> {
  const idRows = await db.execute({
    sql: `SELECT id FROM apps_fts WHERE apps_fts MATCH ? ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    args: [match, ...orderArgs, BROWSE_PAGE_SIZE, offset],
  });
  const apps = await summariesForIds(
    db,
    idRows.rows.map((row) => row.id as string),
  );
  // Never read by the caller (see `browseApps`' `countTotal`).
  if (!countTotal) return { apps, total: -1 };

  const countResult = await db.execute({
    sql: `SELECT COUNT(*) as count FROM (SELECT 1 FROM apps_fts WHERE apps_fts MATCH ? LIMIT ?)`,
    args: [match, SEARCH_COUNT_CAP + 1],
  });
  const count = Number(countResult.rows[0]?.count ?? 0);
  return count > SEARCH_COUNT_CAP
    ? { apps, total: SEARCH_COUNT_CAP, totalCapped: true }
    : { apps, total: count };
}

/** `meta` key naming the layout of catalog's search index — pinned by store-contract.json's `searchIndex`. */
export const SEARCH_INDEX_META_KEY = "searchIndex";

/** The layout `~/search-rank` needs: `apps_fts` carries each app's keywords and prominence — pinned by store-contract.json. */
export const SEARCH_INDEX_VERSION = 2;

/** `meta` key of the best-known apps' names — pinned by store-contract.json's `searchSuggest`. */
export const SEARCH_SUGGEST_META_KEY = "searchSuggest";

// The search index's layout, cached per isolate like `browseKeysCache`. A
// stale 1 after catalog publishes version 2 only keeps the previous ranking
// for a few minutes: its query runs on either layout.
let searchIndexCache: { version: number; expiresAt: number } | undefined;

/** The version of the search index the database holds: 1 without the `meta` row (a dataset published before it existed). One primary-key read per isolate and `LISTING_CACHE_TTL_MS`. */
async function searchIndexVersion(db: Client): Promise<number> {
  if (searchIndexCache && searchIndexCache.expiresAt > Date.now()) return searchIndexCache.version;
  const result = await db.execute({
    sql: `SELECT value FROM meta WHERE key = ?`,
    args: [SEARCH_INDEX_META_KEY],
  });
  let version = 1;
  try {
    const parsed = JSON.parse(String(result.rows[0]?.value ?? "null")) as { version?: unknown };
    if (typeof parsed?.version === "number") version = parsed.version;
  } catch {
    // Not JSON: read as the first layout.
  }
  searchIndexCache = { version, expiresAt: Date.now() + LISTING_CACHE_TTL_MS };
  return version;
}

// Catalog's best-known app names, parsed once per isolate and
// `LISTING_CACHE_TTL_MS`: one `meta` row of about 150 KB, read only when a
// search matched nothing.
let suggestCache: { entries: SuggestEntry[]; expiresAt: number } | undefined;

async function suggestEntries(db: Client): Promise<SuggestEntry[]> {
  if (suggestCache && suggestCache.expiresAt > Date.now()) return suggestCache.entries;
  const result = await db.execute({
    sql: `SELECT value FROM meta WHERE key = ?`,
    args: [SEARCH_SUGGEST_META_KEY],
  });
  const entries = parseSuggestEntries(result.rows[0]?.value);
  suggestCache = { entries, expiresAt: Date.now() + LISTING_CACHE_TTL_MS };
  return entries;
}

/**
 * Catalog's best-known app names as it stores them (`[[id, name], ...]`,
 * most prominent first), for `/api/search-suggest/`: the browser filters
 * them as somebody types (`~/search-suggest`'s `suggestApps`). `undefined`
 * when the catalog can't be read or was published before the list existed.
 */
export async function getSearchSuggestJson(env: ServerEnv): Promise<string | undefined> {
  const db = getClient(env);
  if (!db) return undefined;
  return cachedListing<string | undefined>("searchSuggestJson", undefined, async () => {
    const result = await db.execute({
      sql: `SELECT value FROM meta WHERE key = ?`,
      args: [SEARCH_SUGGEST_META_KEY],
    });
    const value = result.rows[0]?.value;
    return typeof value === "string" ? value : undefined;
  });
}

/** Whether any app matches, stopping at the first: about one row read. */
async function ftsHasMatch(db: Client, match: string): Promise<boolean> {
  const result = await db.execute({
    sql: `SELECT 1 FROM apps_fts WHERE apps_fts MATCH ? LIMIT 1`,
    args: [match],
  });
  return result.rows.length > 0;
}

/** What a free-text search will look for, once it is known that something matches. */
interface SearchPlan {
  /** The query searched: the one typed, or its correction. */
  text: string;
  mode: MatchMode;
  /** Set when `text` isn't what was typed (see `BrowseResult.correctedQuery`). */
  correctedQuery?: string;
}

/**
 * Decides what to search for, from what the index holds (filters aside, so
 * a page and the ones the infinite scroll loads after it always agree):
 *
 * 1. the apps with every word typed ("video editor" is a video editor);
 * 2. when none has them all, the apps with any of them;
 * 3. when no app has even one, the same two steps for the closest
 *    well-known name (`~/search-suggest`: "firefx" is Firefox).
 *
 * `undefined` when nothing matches at all. Each step is one `ftsHasMatch`.
 */
async function planSearch(db: Client, trimmed: string): Promise<SearchPlan | undefined> {
  const resolve = async (text: string): Promise<MatchMode | undefined> => {
    const all = buildFtsClause(text, "all");
    if (!all) return undefined;
    if (await ftsHasMatch(db, all.match)) return "all";
    if (all.words === 1) return undefined;
    const any = buildFtsClause(text, "any");
    return any && (await ftsHasMatch(db, any.match)) ? "any" : undefined;
  };

  const mode = await resolve(trimmed);
  if (mode) return { text: trimmed, mode };
  const corrected = closestQuery(trimmed, await suggestEntries(db));
  if (corrected === undefined || corrected.toLowerCase() === trimmed.toLowerCase()) {
    return undefined;
  }
  const correctedMode = await resolve(corrected);
  return correctedMode
    ? { text: corrected, mode: correctedMode, correctedQuery: corrected }
    : undefined;
}

export interface BrowseOptions {
  interfaceFilter?: InterfaceFilter;
  typeFilter?: TypeFilter;
  category?: string;
  /** A subcategory of `category` (catalog's `subcategory` column); ignored without a category. */
  subcategory?: string;
  /** Restricts to apps with at least one package from this source — matched against the packages_json blob, the only place per-package sources live. */
  source?: PackageSourceId;
  /** `free`: free software only (catalog's `license_kind`). */
  license?: "free";
  /** Suitable for this age: rated in its bracket or a lower one (catalog's `age_bracket`). Unrated products never match. */
  age?: AgeFilter;
  sort?: SortOption;
}

export async function browseApps(
  env: ServerEnv,
  query: string,
  requestedPage: number,
  options: BrowseOptions = {},
  /** `false` skips the free-text `COUNT(*)` — for the infinite scroll's later pages, which never read `total` (see /browse's `loadMore`). */
  countTotal = true,
): Promise<BrowseResult> {
  const db = getClient(env);
  if (!db) return { apps: [], total: 0 };
  // /browse's `server$` call passes whatever the client sent.
  const page = toPageIndex(requestedPage);
  const { interfaceFilter, typeFilter, category, source, sort, ...requested } =
    normalizeBrowseOptions(options);

  // The "free software only" filter needs a dataset with `license_kind`,
  // which the same publish marks with `browseKeys.freeCounts`, and the age
  // filter one with `age_bracket` (`browseKeys.ageFilter`). On an older
  // one the filter is ignored (and /browse hides it) rather than querying a
  // column that isn't there.
  let freeFilter = false;
  let ageFilter = false;
  let subcategoryFilter = false;
  try {
    const keys = await currentBrowseKeys(db);
    freeFilter = keys?.freeCounts === true;
    ageFilter = keys?.ageFilter === true;
    subcategoryFilter = keys?.subcategories === true;
  } catch {
    // No browse keys readable: no filter, the listing still works.
  }
  const license = freeFilter ? requested.license : undefined;
  const age = ageFilter ? requested.age : undefined;
  // An older dataset has no `subcategory` column: the filter is dropped.
  const subcategory = subcategoryFilter ? requested.subcategory : undefined;
  const supported = { freeFilter, ageFilter };

  // /browse's `server$` call passes whatever the client sent here too.
  const trimmed = typeof query === "string" ? query.trim() : "";
  // Nothing the index can look up (see `buildFtsClause`): no search at all.
  if (trimmed && !buildFtsClause(trimmed))
    return { apps: [], total: 0, queryTooShort: true, ...supported };

  // `text` is the free-text query searched (the one typed or its
  // correction, see `planSearch`), `ranked` whether the dataset has the
  // fields `~/search-rank` scores with.
  const runBrowseQuery = async (
    text: string,
    mode: MatchMode,
    ranked: boolean,
  ): Promise<BrowseResult> => {
    const fts = text ? buildFtsClause(text, mode) : undefined;
    const searchOrder = (columns: SearchColumns) =>
      ranked ? buildRankedOrder(text, columns) : buildSearchOrder(text);

    const conditions: string[] = [];
    const conditionArgs: (string | number)[] = [];
    if (fts) conditions.push(fts.where);
    if (interfaceFilter === "gui") {
      conditions.push("kind = 'gui'");
    } else if (interfaceFilter === "cli") {
      // `kind` is only ever written as "gui" or left NULL (see catalog's
      // `AppRecord.kind`, typed `"gui" | undefined` — never any other
      // string), so "not gui" and "IS NULL" are the same set of rows.
      // `kind != 'gui'` on its own can't use an index (negation isn't a
      // b-tree range), same class of gap as content_type IS NOT 'game'
      // below — rewritten to the indexable equivalent.
      conditions.push("kind IS NULL");
    }
    if (typeFilter === "game") {
      conditions.push("content_type = 'game'");
    } else if (typeFilter === "app") {
      conditions.push("content_type IS NULL");
    }
    if (category) {
      conditions.push("category = ?");
      conditionArgs.push(category);
    }
    if (subcategory) {
      conditions.push("subcategory = ?");
      conditionArgs.push(subcategory);
    }
    if (license === "free") conditions.push("license_kind = 'free'");
    if (age !== undefined) {
      conditions.push(`${AGE_BRACKET_COLUMN} <= ?`);
      conditionArgs.push(age);
    }
    if (source) {
      conditions.push("packages_json LIKE ?");
      conditionArgs.push(`%"source":"${source}"%`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const fullConditionArgs = [...(fts?.whereArgs ?? []), ...conditionArgs];
    const offset = page * BROWSE_PAGE_SIZE;

    // No free-text query and at least one filter: try the precomputed
    // count (and, for a source-only page, id list) before any live query.
    let precomputed: PrecomputedBrowse | undefined;
    if (!text && conditions.length > 0) {
      try {
        precomputed = await readPrecomputedBrowse(db, {
          interfaceFilter,
          typeFilter,
          category,
          subcategory,
          source,
          license,
          age,
          sort,
          offset,
        });
      } catch (error) {
        console.error("[catalog] precomputed browse keys unreadable, listing live:", error);
      }
    }
    if (precomputed?.ids) {
      return {
        apps: await summariesForIds(db, precomputed.ids),
        total: precomputed.total,
      };
    }

    if (fts && conditions.length === 1) {
      const { orderBy, orderArgs } = searchOrder(FTS_SEARCH_COLUMNS);
      return searchFtsOnly(
        db,
        fts.match,
        sortClause(sort, orderBy),
        sort === "relevance" ? orderArgs : [],
        offset,
        countTotal,
      );
    }
    const { orderBy, orderArgs } = searchOrder(APPS_SEARCH_COLUMNS);

    const countRows = async (): Promise<number> => {
      if (precomputed) return precomputed.total;
      // Never read by the caller (see `countTotal`): -1 rather than a guess.
      if (text && !countTotal) return -1;
      if (conditions.length === 0) return (await getStats(env)).total;
      const result = await db.execute({
        sql: `SELECT COUNT(*) as count FROM apps ${where}`,
        args: fullConditionArgs,
      });
      return Number(result.rows[0]?.count ?? 0);
    };
    const total = await countRows();

    const listResult = await db.execute({
      sql: `SELECT ${SUMMARY_COLUMNS} FROM apps ${where} ORDER BY ${sortClause(sort, orderBy)} LIMIT ? OFFSET ?`,
      args: [
        ...fullConditionArgs,
        ...(sort === "relevance" ? orderArgs : []),
        BROWSE_PAGE_SIZE,
        offset,
      ],
    });

    return { apps: listResult.rows.map((row) => toSummary(row as unknown as Row)), total };
  };

  // A free-text query has an effectively unbounded key space (arbitrary
  // user input) — stays uncached, same as before. Everything else
  // (filter/category/source/sort/page) is a small, bounded combination
  // that only changes when catalog republishes, same "cache it" reasoning
  // as the homepage's cachedListing queries above. Real cost this fixes,
  // found live via Turso's query stats 2026-09-04: `browseApps`'s
  // `source` filter (`packages_json LIKE`, can't use an index — see
  // catalog's turso-client.ts) was paying two uncached full-table scans
  // — one for COUNT(*), one for the page itself — on every single visit
  // to a source's browse/store page.
  const runSearch = async (): Promise<BrowseResult> => {
    // A dataset published before the ranked index: the previous search, as it was.
    if ((await searchIndexVersion(db)) < SEARCH_INDEX_VERSION) {
      return runBrowseQuery(trimmed, "any", false);
    }
    const plan = await planSearch(db, trimmed);
    if (!plan) return { apps: [], total: 0 };
    const found = await runBrowseQuery(plan.text, plan.mode, true);
    return {
      ...found,
      ...(plan.mode === "any" ? { matchedAny: true } : {}),
      ...(plan.correctedQuery === undefined ? {} : { correctedQuery: plan.correctedQuery }),
    };
  };

  const result = trimmed
    ? await safely({ apps: [], total: 0 }, runSearch)
    : await cachedListing(
        `browseApps:${interfaceFilter}:${typeFilter}:${category ?? ""}:${subcategory ?? ""}:${source ?? ""}:${license ?? ""}:${age ?? ""}:${sort}:${page}`,
        { apps: [], total: 0 },
        () => runBrowseQuery("", "any", false),
      );
  return { ...result, ...supported };
}

/**
 * Every homepage row in one JSON object (`/api/home/`, see `~/home-rows`):
 * the precomputed `listingRows:*` meta rows as stored, keyed by listing,
 * read in one query. Built by string concatenation, no parse or
 * serialization of the listings: this is what keeps the Worker well under
 * its CPU limit. `undefined` when the catalog can't be read.
 */
export async function getHomeRowsJson(env: ServerEnv): Promise<string | undefined> {
  const db = getClient(env);
  if (!db) return undefined;

  return cachedListing<string | undefined>("homeRowsJson", undefined, async () => {
    const keys = HOME_LISTINGS.map(listingRowsKey);
    const listings = await db.execute({
      sql: `SELECT key, value FROM meta WHERE key IN (${keys.map(() => "?").join(", ")})`,
      args: keys,
    });
    const parts = listings.rows.map(
      (row) =>
        `${JSON.stringify(String(row.key).slice(listingRowsKey("").length))}:${String(row.value)}`,
    );
    return `{${parts.join(",")}}`;
  });
}

/** Looks up several apps by id at once, in whatever order the DB returns them — callers that need a specific order (e.g. an editorial block referencing ids in a chosen sequence) should re-sort client-side. Missing ids are silently dropped rather than erroring, since editorial content referencing a since-removed app shouldn't break the whole page. */
export async function getAppsByIds(env: ServerEnv, ids: string[]): Promise<AppSummary[]> {
  const db = getClient(env);
  if (!db || ids.length === 0) return [];

  return safely([], async () => {
    const placeholders = ids.map(() => "?").join(", ");
    const result = await db.execute({
      sql: `SELECT ${SUMMARY_COLUMNS} FROM apps WHERE id IN (${placeholders})`,
      args: ids,
    });
    return result.rows.map((row) => toSummary(row as unknown as Row));
  });
}

export async function getAppById(env: ServerEnv, id: string): Promise<CatalogApp | null> {
  const db = getClient(env);
  if (!db) return null;

  return safely(null, async () => {
    const result = await db.execute({ sql: `SELECT * FROM apps WHERE id = ?`, args: [id] });
    const row = result.rows[0];
    return row ? toCatalogApp(row as unknown as Row) : null;
  });
}

/**
 * The current id of an app whose id changed (`tuxery/catalog`'s
 * `id_aliases`, see its src/store/id-aliases.ts: a group that gained a
 * Snap or Flatpak, a rename, a merge), or null when `id` names no former
 * app. One primary-key read. A database published before aliases existed
 * has no such table: that is no alias, not a failed query.
 */
export async function getAppIdAlias(env: ServerEnv, id: string): Promise<string | null> {
  const db = getClient(env);
  if (!db) return null;

  return safely(null, async () => {
    try {
      const result = await db.execute({
        sql: `SELECT target FROM id_aliases WHERE alias = ?`,
        args: [id],
      });
      const target = result.rows[0]?.target;
      return typeof target === "string" ? target : null;
    } catch (error) {
      if (isMissingTable(error, "id_aliases")) return null;
      throw error;
    }
  });
}

/** Whether a query failed only because `table` doesn't exist (SQLite's own wording, kept by libSQL and Turso). */
export function isMissingTable(error: unknown, table: string): boolean {
  return error instanceof Error && error.message.includes(`no such table: ${table}`);
}

/** Length of catalog's precomputed trending/new/by-source lists — pinned by store-contract.json. */
export const TRENDING_PAGE_SIZE = 60;

// The icon_url-only requirement every trending/category-preview list below
// mentions ("HAS_VISUAL_ASSET") is enforced in `tuxery/catalog`'s
// `turso-client.ts` now (`hasVisualAsset`), not here — these lists are
// precomputed there, not queried live. See that function's doc comment
// for why icon_url specifically (not screenshots too, despite the name):
// a real bug, found live once the homepage's Trending row split into
// per-type rows — `AppCard` has no `screenshots` prop and never renders
// one, so a screenshot-only app rendered as a bare placeholder-icon card
// regardless, the exact thing a broader "has *some* visual asset" filter
// was supposed to prevent.

/** Reads a precomputed ordered app-id list from `meta` (written by `tuxery/catalog`'s `turso-client.ts`, `publish()`'s `computeListingIds`) — see `getTrendingApps`'s doc comment for why this replaced a live query. */
async function idsFromMeta(db: Client, key: string): Promise<string[]> {
  const result = await db.execute({ sql: `SELECT value FROM meta WHERE key = ?`, args: [key] });
  const value = result.rows[0]?.value as string | undefined;
  return value ? (JSON.parse(value) as string[]) : [];
}

/**
 * Resolves a precomputed ordered id list to full `AppSummary` rows via a
 * single bounded `WHERE id IN (...)` — a PK lookup, cheap regardless of
 * table size, same as the existing `getAppsByIds`. Order is preserved
 * explicitly (re-keyed by id, then walked in the input list's order)
 * since SQL's `IN (...)` doesn't guarantee row order matches — unlike
 * `getAppsByIds`, whose callers don't care about order, these lists are
 * pre-ranked (popularity/recency/installs) and that ranking is the point.
 */
async function summariesForIds(db: Client, ids: string[]): Promise<AppSummary[]> {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(", ");
  const result = await db.execute({
    sql: `SELECT ${SUMMARY_COLUMNS} FROM apps WHERE id IN (${placeholders})`,
    args: ids,
  });
  const rowsById = new Map(
    result.rows.map((row) => [(row as unknown as Row).id as string, row as unknown as Row]),
  );
  return ids.flatMap((id) => {
    const row = rowsById.get(id);
    return row ? [toSummary(row)] : [];
  });
}

/** Key of the `meta` row holding one listing's summary rows, pre-rendered by catalog's `publish()` — format pinned by store-contract.json. */
export function listingRowsKey(listing: string): string {
  return `listingRows:${listing}`;
}

/**
 * One precomputed listing (`trending:all`, `categoryPreview:<category>`,
 * ...), capped at `limit`. Reads the summary rows catalog pre-renders under
 * `listingRows:<key>` — one `meta` row for the whole list, run through the
 * same `toSummary()` as a live row — instead of the id list plus a `WHERE
 * id IN (...)` lookup that reads one row per app (60 for a trending list).
 * A dataset published before those rows existed falls back to the id list.
 */
async function listingFromMeta(db: Client, key: string, limit?: number): Promise<AppSummary[]> {
  const result = await db.execute({
    sql: `SELECT value FROM meta WHERE key = ?`,
    args: [listingRowsKey(key)],
  });
  const value = result.rows[0]?.value;
  if (typeof value === "string") {
    return (JSON.parse(value) as Row[]).slice(0, limit).map((row) => toSummary(row));
  }
  const ids = await idsFromMeta(db, key);
  return summariesForIds(db, ids.slice(0, limit));
}

/**
 * Apps with a real cross-source popularity score, highest first — see
 * `tuxery/catalog`'s `CatalogApp.popularity` doc comment for how it's
 * computed. Apps with no score are excluded entirely rather than sorted
 * to the bottom — "no signal" isn't "unpopular". `typeFilter: "game"` is
 * real positive evidence; "app" is just its complement. Also requires an
 * icon (not screenshot-only) — see the comment above `TRENDING_PAGE_SIZE`.
 *
 * Reads a precomputed `trending:<typeFilter>` id list from `meta` instead
 * of running this `WHERE popularity IS NOT NULL ... ORDER BY popularity
 * DESC LIMIT` live — same "precompute once at publish time, `meta` read
 * instead of a live aggregate/scan" fix as `getCategories`, extended here
 * once that one (found live in Turso's query stats the day the read quota
 * was fully exhausted, 2026-09-11) proved the pattern.
 */
export async function getTrendingApps(
  env: ServerEnv,
  typeFilter: TypeFilter = "all",
): Promise<AppSummary[]> {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing(`getTrendingApps:${typeFilter}`, [], async () => {
    return listingFromMeta(db, `trending:${typeFilter}`);
  });
}

/**
 * Apps sorted by their most recent release date, newest first — powers the
 * homepage's "New games" row. `last_updated` is each source's own newest
 * `<release>` timestamp (see `tuxery/catalog`'s `CatalogApp.lastUpdated`
 * doc comment), only populated by Flathub/AppCenter today — apps with no
 * value are excluded entirely rather than sorted to the bottom, same
 * "no signal isn't evidence of anything" discipline as `getTrendingApps`.
 *
 * Reads a precomputed `newApps:<typeFilter>` id list — see
 * `getTrendingApps`'s doc comment.
 */
export async function getNewApps(
  env: ServerEnv,
  typeFilter: TypeFilter = "all",
): Promise<AppSummary[]> {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing(`getNewApps:${typeFilter}`, [], async () => {
    return listingFromMeta(db, `newApps:${typeFilter}`);
  });
}

/**
 * Apps ranked by installs over the last 7 days, not lifetime total — a
 * lifetime figure would always favor old, long-established apps over ones
 * genuinely popular *right now*. Powers the homepage's "Download trends"
 * row. `installs_last_7_days` is Flathub's own per-app stats API only
 * today (see `tuxery/catalog`'s `CatalogApp.installsLast7Days` doc
 * comment) — same "excluded entirely, not sorted to the bottom" gating as
 * `getTrendingApps`.
 *
 * Reads a precomputed `downloadTrending:<typeFilter>` id list — see
 * `getTrendingApps`'s doc comment.
 */
export async function getDownloadTrendingApps(
  env: ServerEnv,
  typeFilter: TypeFilter = "all",
): Promise<AppSummary[]> {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing(`getDownloadTrendingApps:${typeFilter}`, [], async () => {
    return listingFromMeta(db, `downloadTrending:${typeFilter}`);
  });
}

/**
 * Popularity-ranked apps with at least one package from `source` — powers
 * a source's own dedicated page (`/sources/[id]/`'s trending row). Same
 * `packages_json LIKE` match `browseApps`'s own `source` filter uses (the
 * only place per-package sources live), same popularity/visual-asset
 * gating as `getTrendingApps`.
 *
 * Reads a precomputed `trendingBySource:<source>` id list, sliced to
 * `limit` (the precomputed list itself is capped at `TRENDING_PAGE_SIZE`,
 * same as every other precomputed list here) — see `getTrendingApps`'s
 * doc comment.
 */
export async function getTrendingAppsBySource(
  env: ServerEnv,
  source: PackageSourceId,
  limit = TRENDING_PAGE_SIZE,
): Promise<AppSummary[]> {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing(`getTrendingAppsBySource:${source}:${limit}`, [], async () => {
    return listingFromMeta(db, `trendingBySource:${source}`, limit);
  });
}

/**
 * Apps with a package from `source`, newest first by that source's own
 * date: the project's newest release, or else the package's build or
 * upload date — powers a store page's "Recently updated" row. Reads a
 * precomputed `recentlyUpdatedBySource:<source>` id list (see
 * `tuxery/catalog`'s `sourceUpdatedAt`); empty for a source that dates
 * nothing (GOG, Lutris).
 */
export async function getRecentlyUpdatedAppsBySource(
  env: ServerEnv,
  source: PackageSourceId,
  limit = TRENDING_PAGE_SIZE,
): Promise<AppSummary[]> {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing(`getRecentlyUpdatedAppsBySource:${source}:${limit}`, [], async () => {
    return listingFromMeta(db, `recentlyUpdatedBySource:${source}`, limit);
  });
}

/** Length of catalog's precomputed `categoryPreview:*` lists — pinned by store-contract.json. */
export const CATEGORY_PREVIEW_SIZE = 12;

/**
 * A small preview of apps from one category — powers the homepage's
 * per-category rows (Productivity, Creativity, ...). Popularity-scored
 * apps surface first (only ~10% of the catalog has a score — see
 * `getTrendingApps`'s doc comment), alphabetical after that so every
 * category still shows something even with zero scored apps in it,
 * rather than an empty row. Also requires an icon (not screenshot-only) —
 * see the comment above `TRENDING_PAGE_SIZE`.
 *
 * Reads a precomputed `categoryPreview:<category>` id list, sliced to
 * `limit` — this was the second-largest cost in Turso's own query stats
 * the day the read quota was fully exhausted (2026-09-11): ~1,940 rows
 * read per call, 343K rows for 177 calls in one sample window (the live
 * query had no index covering `category` + the `popularity` sort
 * together). See `getTrendingApps`'s doc comment for the general fix.
 */
export async function getAppsByCategory(
  env: ServerEnv,
  category: string,
  limit = CATEGORY_PREVIEW_SIZE,
) {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing<AppSummary[]>(`getAppsByCategory:${category}:${limit}`, [], async () => {
    return listingFromMeta(db, `categoryPreview:${category}`, limit);
  });
}

export interface CategoryCount {
  category: string;
  count: number;
}

/**
 * Every real category with at least one app, most populated first — powers
 * the /categories listing and the homepage's "Browse by category" grid.
 * `typeFilter` scopes to apps or games — catalog draws each from its own
 * taxonomy now (see `tuxery/catalog`'s `CatalogApp.category` doc comment),
 * so the two never mix; "To Classify" is a real category like any other
 * and shows up here too, usually the largest by far.
 *
 * Reads a precomputed `categoryCounts:<typeFilter>` blob from `meta` —
 * never `GROUP BY category` on `apps` at request time, same discipline as
 * `getStats`. This used to run `SELECT category, COUNT(*) ... GROUP BY
 * category` live: under `typeFilter: "app"` that's `WHERE content_type IS
 * NULL`, which matches nearly the entire catalog (only games get a
 * non-NULL content_type), so the index barely narrowed it — a near-full
 * scan on every call regardless. Found live in Turso's own query stats the
 * day the read quota was fully exhausted (2026-09-11), by far the largest
 * single cost: ~165,600 rows read per call, 4.14M rows for just 25 calls
 * in one sample window. Category counts only change when `tuxery/catalog`
 * republishes (manual, infrequent) — `turso-client.ts`'s `publish()`
 * computes all three variants once, in memory, from the same dataset it's
 * already writing, and stores them alongside `generatedAt`/`totalApps`.
 */
export async function getCategories(
  env: ServerEnv,
  typeFilter: TypeFilter = "all",
): Promise<CategoryCount[]> {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing(`getCategories:${typeFilter}`, [], async () => {
    const result = await db.execute({
      sql: `SELECT value FROM meta WHERE key = ?`,
      args: [`categoryCounts:${typeFilter}`],
    });
    const value = result.rows[0]?.value as string | undefined;
    return value ? (JSON.parse(value) as CategoryCount[]) : [];
  });
}

export interface SubcategoryCount {
  category: string;
  subcategory: string;
  count: number;
}

/**
 * Every subcategory with its number of products, for one type or all,
 * largest category first and largest subcategory first inside each:
 * catalog's precomputed `subcategoryCounts:` row, one read, cached like
 * `getCategories`. Empty on a dataset published before subcategories.
 */
export async function getSubcategories(
  env: ServerEnv,
  typeFilter: TypeFilter = "all",
): Promise<SubcategoryCount[]> {
  const db = getClient(env);
  if (!db) return [];

  return cachedListing(`getSubcategories:${typeFilter}`, [], async () => {
    const result = await db.execute({
      sql: `SELECT value FROM meta WHERE key = ?`,
      args: [subcategoryCountsKey(typeFilter)],
    });
    const value = result.rows[0]?.value as string | undefined;
    return value ? (JSON.parse(value) as SubcategoryCount[]) : [];
  });
}

/**
 * The most popular products of each of `subcategories` (all of one
 * `category`), `size` each, popular first: the first chunk of each
 * subcategory's precomputed /browse list (`subcategoryIds:`), all read in
 * one pinned batch, then their rows in one `id IN (...)` query. Two
 * queries whatever the number of subcategories, cached like the other
 * listings. A subcategory missing from the dataset gets no entry; on a
 * dataset published before subcategories, the result is empty.
 */
export async function getSubcategoryTops(
  env: ServerEnv,
  category: string,
  subcategories: readonly string[],
  size: number,
): Promise<Record<string, AppSummary[]>> {
  const db = getClient(env);
  if (!db || subcategories.length === 0) return {};

  const key = `getSubcategoryTops:${category}:${size}:${subcategories.join("\u0000")}`;
  return cachedListing<Record<string, AppSummary[]>>(key, {}, async () => {
    let keys = await currentBrowseKeys(db);
    for (let attempt = 0; attempt < 2 && keys?.subcategories === true; attempt++) {
      const generation = keys.generation;
      // eslint-disable-next-line no-await-in-loop
      const read = await readPinned(
        db,
        generation,
        subcategories.map((subcategory) => ({
          sql: `SELECT value FROM meta WHERE key = ?`,
          args: [subcategoryIdsChunkKey(generation, 0, category, subcategory)],
        })),
      );
      if (read.kind === "stale") {
        keys = rememberBrowseKeys(read.keys);
        continue;
      }
      const idsBySub = subcategories.map((_, i) =>
        (JSON.parse(metaValue(read.results[i]) ?? "[]") as string[]).slice(0, size),
      );
      const ids = [...new Set(idsBySub.flat())];
      if (ids.length === 0) return {};
      // eslint-disable-next-line no-await-in-loop
      const rows = await db.execute({
        sql: `SELECT ${SUMMARY_COLUMNS} FROM apps WHERE id IN (${ids.map(() => "?").join(", ")})`,
        args: ids,
      });
      const byId = new Map(
        rows.rows.map((row) => [String(row.id), toSummary(row as unknown as Row)]),
      );
      return Object.fromEntries(
        subcategories.map((subcategory, i) => [
          subcategory,
          idsBySub[i].flatMap((id) => byId.get(id) ?? []),
        ]),
      );
    }
    return {};
  });
}

/**
 * Reads precomputed totals from the `meta` table — never `COUNT(*)` on `apps` at request time.
 *
 * Only the two keys it needs, by primary key: `meta` also holds every
 * precomputed browse count and source id chunk (~4.7k rows, ~6 MB), and an
 * unfiltered `SELECT key, value FROM meta` read all of them on every
 * homepage, /status and app detail page — found live 2026-10-04, ~4.7k rows
 * read per call for two scalars.
 */
export async function getStats(env: ServerEnv): Promise<CatalogStats> {
  const db = getClient(env);
  if (!db) return EMPTY_STATS;

  return cachedListing("getStats", EMPTY_STATS, async () => {
    const result = await db.execute(
      `SELECT key, value FROM meta WHERE key IN ('totalApps', 'generatedAt', '${BUILD_INFO_META_KEY}')`,
    );
    const meta = Object.fromEntries(result.rows.map((row) => [row.key, row.value])) as Record<
      string,
      string
    >;
    return {
      total: Number(meta.totalApps ?? 0),
      generatedAt: meta.generatedAt ?? "",
      buildInfo: parseBuildInfo(meta[BUILD_INFO_META_KEY]),
    };
  });
}

/**
 * catalog's per-source terms record (the `sourceTerms` meta row), for
 * /docs/sources/<id>/. One primary-key read, cached like the listings;
 * `undefined` on a dataset published before catalog wrote it.
 */
export async function getSourceTerms(env: ServerEnv): Promise<SourceTerms | undefined> {
  const db = getClient(env);
  if (!db) return undefined;

  return cachedListing<SourceTerms | undefined>("getSourceTerms", undefined, async () => {
    const result = await db.execute({
      sql: `SELECT value FROM meta WHERE key = ?`,
      args: [SOURCE_TERMS_META_KEY],
    });
    return parseSourceTerms(result.rows[0]?.value);
  });
}

/**
 * How many published apps carry at least one package from each source —
 * the docs' per-source coverage page. Read from the same precomputed
 * `count:` keys `/browse/?source=X` uses (one `meta` row per source, all in
 * one pinned read), never a `packages_json LIKE` scan. Empty when the
 * dataset predates browse keys; a source with no key has no apps.
 */
export async function getSourceCounts(
  env: ServerEnv,
): Promise<Partial<Record<PackageSourceId, number>>> {
  const db = getClient(env);
  if (!db) return {};

  return cachedListing("getSourceCounts", {}, async () => {
    let keys = await currentBrowseKeys(db);
    for (let attempt = 0; attempt < 2 && keys; attempt++) {
      const generation = keys.generation;
      // Sequential on purpose, same as `readPrecomputedBrowse`: a retry
      // only happens once the previous attempt found the generation stale.
      // eslint-disable-next-line no-await-in-loop
      const read = await readPinned(
        db,
        generation,
        ALL_PACKAGE_SOURCE_IDS.map((source) => ({
          sql: `SELECT value FROM meta WHERE key = ?`,
          args: [countKey(generation, "all", "all", source, undefined)],
        })),
      );
      if (read.kind === "stale") {
        keys = rememberBrowseKeys(read.keys);
        continue;
      }
      return Object.fromEntries(
        ALL_PACKAGE_SOURCE_IDS.map((source, i) => [
          source,
          Number(metaValue(read.results[i]) ?? 0),
        ]),
      );
    }
    return {};
  });
}

/** What the sitemap index lists app sitemaps from: every category and its size, and when catalog published them. */
export interface AppSitemapSource {
  categories: CategorySize[];
  generatedAt?: string;
}

const CATEGORY_SIZES_META_KEY = "categoryCounts:all";

function parseCategorySizes(value: string | undefined): CategorySize[] {
  return value ? (JSON.parse(value) as CategorySize[]) : [];
}

/**
 * The categories the app sitemaps are cut from (`~/sitemap`): two `meta`
 * rows. `undefined` when there is no database, or the dataset predates
 * catalog's per-category id lists — the index then lists no app sitemap.
 */
export async function getAppSitemapSource(env: ServerEnv): Promise<AppSitemapSource | undefined> {
  const db = getClient(env);
  if (!db) return undefined;

  return safely(undefined, async () => {
    const keys = await currentBrowseKeys(db);
    if (!keys?.categoryIds) return undefined;
    const result = await db.execute({
      sql: `SELECT key, value FROM meta WHERE key IN (?, ?)`,
      args: [CATEGORY_SIZES_META_KEY, "generatedAt"],
    });
    const meta = new Map(result.rows.map((row) => [row.key as string, row.value as string]));
    return {
      categories: parseCategorySizes(meta.get(CATEGORY_SIZES_META_KEY)),
      generatedAt: meta.get("generatedAt"),
    };
  });
}

/**
 * The app ids of one app sitemap part, by file name (`~/sitemap`'s
 * `findAppSitemapPart`), from catalog's per-category id lists: the
 * categories' sizes, then the `categoryIds:` chunk rows covering the part
 * (~20 rows), each read pinned to the generation they belong to (see
 * `readPinned`). `null` when no part has that name (or the dataset has no
 * per-category lists); `undefined` without a database, or when the read
 * failed (logged, and noted so the answer isn't cached).
 */
export async function getAppSitemapPart(
  env: ServerEnv,
  name: string,
): Promise<string[] | null | undefined> {
  const db = getClient(env);
  if (!db) return undefined;

  return safely<string[] | null | undefined>(undefined, async () => {
    let keys = await currentBrowseKeys(db);
    for (let attempt = 0; attempt < 2 && keys?.categoryIds; attempt++) {
      const generation = keys.generation;
      // Sequential on purpose, same as `readPrecomputedBrowse`: the chunks
      // to read depend on the sizes, and a retry only happens once a read
      // found the generation stale.
      // eslint-disable-next-line no-await-in-loop
      const sizes = await readPinned(db, generation, [
        { sql: `SELECT value FROM meta WHERE key = ?`, args: [CATEGORY_SIZES_META_KEY] },
      ]);
      if (sizes.kind === "stale") {
        keys = rememberBrowseKeys(sizes.keys);
        continue;
      }
      const part = findAppSitemapPart(name, parseCategorySizes(metaValue(sizes.results[0])));
      if (!part) return null;

      const chunkSize = keys.sourceIdsChunkSize;
      const indexes = chunkIndexesFor(part.start, part.end, chunkSize);
      // eslint-disable-next-line no-await-in-loop
      const chunkRows = await readPinned(
        db,
        generation,
        indexes.map((index) => ({
          sql: `SELECT value FROM meta WHERE key = ?`,
          args: [categoryIdsChunkKey(generation, index, part.category)],
        })),
      );
      if (chunkRows.kind === "stale") {
        keys = rememberBrowseKeys(chunkRows.keys);
        continue;
      }
      const chunks = new Map(
        indexes.map((index, i) => [
          index,
          JSON.parse(metaValue(chunkRows.results[i]) ?? "[]") as string[],
        ]),
      );
      const ids = sliceFromChunks(chunks, part.start, part.end, chunkSize);
      // Catalog writes every chunk before it publishes the generation: a
      // short list means the data is off, and is not worth a day in cache.
      if (ids.length !== part.end - part.start) {
        throw new Error(`${name}: ${ids.length} ids, ${part.end - part.start} expected`);
      }
      return ids;
    }
    // No per-category lists: the index lists no app sitemap either.
    if (!keys?.categoryIds) return null;
    throw new Error(`${name}: the catalog republished during both reads`);
  });
}
