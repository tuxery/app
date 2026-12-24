import { safeParseStrict } from "helpers4/json";

// tuxery/catalog's config/source-terms.json, as its publish writes it to the
// `sourceTerms` meta row (catalog's src/pipeline/source-terms.ts). Rendered
// by /docs/sources/<id>/. No shared package between the repos: this type
// mirrors the fields the page reads, and a malformed row reads as absent.

export interface SourceTermsEvidence {
  url: string;
  /** Whether we could read the page itself (false: behind an anti-bot check, a 404...). */
  read: boolean;
  finding: string;
}

export interface SourceTermsRecord {
  verdict: string;
  automatedFetch: string;
  publicStorage: string;
  attribution: string | null;
  fieldLicense: string;
  evidence: SourceTermsEvidence[];
  note?: string;
}

export interface SourceTerms {
  checkedOn: string;
  disclaimer: string;
  sources: Record<string, SourceTermsRecord>;
}

export const SOURCE_TERMS_META_KEY = "sourceTerms";

/** The `sourceTerms` row's JSON, `undefined` when absent or malformed. */
export function parseSourceTerms(value: unknown): SourceTerms | undefined {
  if (typeof value !== "string") return undefined;
  const parsed = safeParseStrict<Partial<SourceTerms>>(value);
  return typeof parsed?.checkedOn === "string" &&
    typeof parsed.sources === "object" &&
    parsed.sources !== null
    ? (parsed as SourceTerms)
    : undefined;
}

/**
 * Catalog connectors that list no packages of their own but read the same
 * provider as a source: `github-stars` (the stars of every app's GitHub
 * repository) uses GitHub's API, like GitHub Releases.
 */
const COMPANION_RECORDS: Record<string, string[]> = {
  "github-releases": ["github-stars"],
};

/**
 * The catalog records that describe one of the app's sources: its own, plus
 * the AppStream connector catalog counts with it (`deb-debian` and
 * `deb-debian-appstream`) and any `COMPANION_RECORDS`, own record first. Pure.
 */
export function recordsFor(
  terms: SourceTerms,
  source: string,
): { id: string; record: SourceTermsRecord }[] {
  return [source, `${source}-appstream`, ...(COMPANION_RECORDS[source] ?? [])]
    .filter((id) => terms.sources[id])
    .map((id) => ({ id, record: terms.sources[id] as SourceTermsRecord }));
}

/** Plain-words labels for the record's codes. */
export const VERDICT_LABELS: Record<string, string> = {
  clear: "Clear: the terms allow our use",
  "low-risk-no-terms": "Low risk: no terms found, and the index is published for software to read",
  "owner-review": "Under review: the terms restrict our use, or don't settle it",
};

export const FETCH_LABELS: Record<string, string> = {
  allowed: "Allowed",
  "public-mirror-no-terms": "A public mirror, no terms found",
  discouraged: "Discouraged (robots.txt or terms)",
  "forbidden-by-text": "Forbidden by its terms, so we paused it",
  "not-applicable": "Not applicable (our own list)",
  unverified: "Not checked yet",
};

export const STORAGE_LABELS: Record<string, string> = {
  allowed: "Public: in our repository and the open-data downloads",
  "public-index":
    "Public: an index published for software to read, kept in our repository and removed on request",
  forbidden: "Private: shown on Tuxery, not redistributed",
  unclear: "Public, though no document settles it",
};
