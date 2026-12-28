// Pure half of "did you mean": finds the well-known app a search that
// matched nothing was probably after ("firefx", "libre ofice"), among the
// names catalog publishes for it (`searchSuggest`, the few thousand most
// prominent apps, most prominent first; see `tuxery/catalog`'s
// `search-index.ts`). Run by `~/catalog` only when a search has no result.

/** One app of catalog's `searchSuggest` list. */
export interface SuggestEntry {
  id: string;
  name: string;
  /** The name as compared: see `normalizeForCompare`. */
  key: string;
  /** Where the app sits (its subcategory, else its category), when catalog gives one. */
  label?: string;
  /** The app's icon, for the best-known apps only: as catalog publishes it, to be checked before it becomes a `src`. */
  icon?: string;
  /** The name's own words of `MIN_QUERY_LENGTH` letters or more, lower case: "Chromium Web Browser" is also found as "chromium". */
  words: string[];
  /** The label's words, as compared: Firefox, in "Web Browsers", is also found as "browser". */
  labelWords: string[];
  /** The terms catalog's editors picked this very app for, as compared: "browser" for Firefox, "photoshop" for GIMP. */
  terms: string[];
}

/**
 * A name or a query as compared: lower case, without diacritics, letters
 * and digits only. Spaces go too, so "libre ofice" is one letter away from
 * "LibreOffice".
 */
export function normalizeForCompare(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]/gu, "");
}

/** The words of a name or a label, each as compared, without the ones shorter than `minLength`. */
function comparedWords(text: string, minLength: number): string[] {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .map(normalizeForCompare)
    .filter((word) => word.length >= minLength);
}

/** Catalog's `searchSuggest` meta value (`[[id, name, label, icon, terms], ...]`, the last three optional: a list published before them has none) as entries; anything else reads as an empty list. */
export function parseSuggestEntries(value: unknown): SuggestEntry[] {
  if (typeof value !== "string") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const entries: SuggestEntry[] = [];
  for (const item of parsed) {
    if (!Array.isArray(item)) continue;
    const [id, name, label, icon, terms] = item as unknown[];
    if (typeof id !== "string" || typeof name !== "string") continue;
    const key = normalizeForCompare(name);
    if (!key) continue;
    entries.push({
      id,
      name,
      key,
      words: comparedWords(name, MIN_QUERY_LENGTH).filter((word) => word !== key),
      labelWords: typeof label === "string" ? comparedWords(label, MIN_KIND_LENGTH) : [],
      terms: Array.isArray(terms)
        ? terms
            .filter((term): term is string => typeof term === "string")
            .map(normalizeForCompare)
            .filter(Boolean)
        : [],
      ...(typeof label === "string" && label ? { label } : {}),
      ...(typeof icon === "string" && icon ? { icon } : {}),
    });
  }
  return entries;
}

/** The shortest query worth correcting: below it, one typo away is too many different words. */
const MIN_QUERY_LENGTH = 4;

/** The fewest characters compared with what an app is, rather than with its name: its label's words and the terms picked for it. */
const MIN_KIND_LENGTH = 3;

/**
 * How many typos a query of this length may have: one up to 7 characters
 * ("firefx"), two beyond ("thunderbrid", "libreofice"). A third of the
 * word wrong is another word.
 */
function maxDistance(length: number): number {
  return length <= 7 ? 1 : 2;
}

/**
 * The number of single-character edits between two strings (insert, delete,
 * replace, or swap two neighbours: "fierfox"), or `max + 1` as soon as it
 * is known to exceed `max`.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let twoBack: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(
        (previous[j] as number) + 1,
        (current[j - 1] as number) + 1,
        (previous[j - 1] as number) + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, (twoBack[j - 2] as number) + 1);
      }
      current.push(value);
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return max + 1;
    twoBack = previous;
    previous = current;
  }
  return previous[b.length] as number;
}

/**
 * What a query that matched nothing was most likely meant to be: the name
 * of the closest app within `maxDistance` typos, the most prominent among
 * equally close ones (the list's order), or else the closest single word of
 * a name ("chromum": "chromium", from "Chromium Web Browser"). `undefined`
 * when nothing is close enough, or the query is too short to tell.
 */
export function closestQuery(query: string, entries: readonly SuggestEntry[]): string | undefined {
  const key = normalizeForCompare(query);
  if (key.length < MIN_QUERY_LENGTH) return undefined;
  const max = maxDistance(key.length);

  let best: string | undefined;
  let bestDistance = max + 1;
  for (const entry of entries) {
    const distance = editDistance(key, entry.key, bestDistance - 1);
    if (distance < bestDistance) {
      // Distance 0 is the query under another spelling ("Libre Office"):
      // still worth searching for under the app's own name.
      best = entry.name;
      bestDistance = distance;
      if (distance <= 1) return best;
    }
  }
  if (best !== undefined) return best;

  for (const entry of entries) {
    for (const word of entry.words) {
      const distance = editDistance(key, word, bestDistance - 1);
      if (distance < bestDistance) {
        best = word;
        bestDistance = distance;
        if (distance <= 1) return best;
      }
    }
  }
  return best;
}

/** Whether `name` starts with `typed` give or take one typo: a letter missing, one too many, a wrong one or two swapped. */
function startsWithinOneTypo(name: string, typed: string): boolean {
  return [typed.length - 1, typed.length, typed.length + 1].some(
    (length) => editDistance(typed, name.slice(0, length), 1) <= 1,
  );
}

/** The fewest characters typed before anything is suggested. */
export const SUGGEST_MIN_LENGTH = 2;

/**
 * The apps to suggest while somebody types, best first, `limit` at most.
 * Somebody types a name ("fire") or what they are after ("browser",
 * "photoshop"), and both must lead to the app people mean:
 *
 * 1. the app named exactly that;
 * 2. the names starting with what was typed, and the apps catalog's editors
 *    picked for a term starting with it (Firefox for "browser", as in the
 *    full search: names alone offered "DB Browser for SQLite");
 * 3. the names with a word starting with it, and the apps whose label has
 *    one ("Web Browsers", "Email Clients");
 * 4. the names containing it;
 * 5. from four characters, the names it is one typo away from starting
 *    ("firfo": Firefox).
 *
 * Inside each group the list's own order, most prominent first. Runs in
 * the browser on catalog's `searchSuggest` list, so typing never costs a
 * request.
 */
export function suggestApps(
  typed: string,
  entries: readonly SuggestEntry[],
  limit = 6,
): SuggestEntry[] {
  const key = normalizeForCompare(typed);
  if (key.length < SUGGEST_MIN_LENGTH) return [];
  const byKind = key.length >= MIN_KIND_LENGTH;
  const startsWithKey = (word: string): boolean => word.startsWith(key);
  const tiers: SuggestEntry[][] = [[], [], [], [], []];
  // Once the second group fills the list by itself, only an app named
  // exactly that can still enter it.
  let full = false;
  for (const entry of entries) {
    if (entry.key === key) tiers[0]?.push(entry);
    else if (full) continue;
    else if (entry.key.startsWith(key) || (byKind && entry.terms.some(startsWithKey))) {
      full = tiers[1]?.push(entry) === limit;
    } else if (
      entry.words.some(startsWithKey) ||
      (byKind && entry.labelWords.some(startsWithKey))
    ) {
      tiers[2]?.push(entry);
    } else if (key.length >= 3 && entry.key.includes(key)) tiers[3]?.push(entry);
    else if (key.length >= MIN_QUERY_LENGTH && startsWithinOneTypo(entry.key, key)) {
      tiers[4]?.push(entry);
    }
  }
  return tiers.flat().slice(0, limit);
}
