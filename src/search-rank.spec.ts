import { createClient, type Client } from "@libsql/client";
import { beforeAll, describe, expect, it } from "vitest";
import contract from "./store-contract.json";
import { buildFtsClause, type MatchMode } from "~/search-fts";
import {
  APPS_SEARCH_COLUMNS,
  buildRankedOrder,
  FTS_SEARCH_COLUMNS,
  pickedKeyword,
} from "~/search-rank";

// The order is SQL: checked on a real FTS5 index with catalog's layout
// (store-contract.json's `searchIndex.ftsColumns`), in memory.

/** id, name, short description, keywords, prominence. */
type Fixture = [string, string, string, string | null, number];

const APPS: Fixture[] = [
  [
    "firefox",
    "Firefox",
    "Fast, Private & Safe Web Browser",
    "Web Browsers | browser | Mozilla",
    99,
  ],
  [
    "chromium",
    "Chromium Web Browser",
    "The web browser from Chromium project",
    "Web Browsers | browser",
    85,
  ],
  ["browsers", "browsers", "Launch browsers from the command line", null, 22],
  ["browserify", "browserify", "browser-side require() the node way", "Developer Tools", 18],
  [
    "gimp",
    "GIMP",
    "High-end image creation and manipulation",
    `${pickedKeyword("photoshop")} | ${pickedKeyword("photo editor")} | Image Viewers & Tools`,
    92,
  ],
  ["photoshop-cs6", "PhotoshopCS6 for Linux", "Installer script", null, 8],
  ["kdenlive", "Kdenlive", "Video editor", `${pickedKeyword("video editor")} | Video Editing`, 92],
  ["video-editor-9000", "Video Editor 9000", "Edit videos", "Video Editing", 10],
  ["video-player", "Video Player", "Plays videos", "Video Players & Media Centers", 60],
  ["text-editor", "Text Editor", "Edit text files", "Text Editors | éditeur de texte", 80],
  ["zoom", "Zoom", "Video meetings", "Calls & Video Meetings", 55],
  ["zoom-player", "zoom-player", "A media player", null, 70],
  ["obs", "OBS Studio", "Live streaming and screen recording", "Recording & Streaming | qt", 97],
  ["obs-cli", "obs-cli", "Control OBS from a terminal", null, 30],
];

let db: Client;

beforeAll(async () => {
  db = createClient({ url: "file::memory:" });
  await db.execute(
    `CREATE VIRTUAL TABLE apps_fts USING fts5(${contract.searchIndex.ftsColumns
      .map((column) => (column === "prominence" ? `${column} UNINDEXED` : column))
      .join(", ")}, tokenize='trigram remove_diacritics 1', detail='full')`,
  );
  await db.execute(
    `CREATE TABLE apps (id TEXT PRIMARY KEY, name TEXT, short_description TEXT, search_keywords TEXT, search_prominence INTEGER)`,
  );
  for (const row of APPS) {
    // eslint-disable-next-line no-await-in-loop
    await db.execute({ sql: `INSERT INTO apps_fts VALUES (?, ?, ?, ?, ?)`, args: row });
    // eslint-disable-next-line no-await-in-loop
    await db.execute({ sql: `INSERT INTO apps VALUES (?, ?, ?, ?, ?)`, args: row });
  }
});

async function search(query: string, mode: MatchMode = "all"): Promise<string[]> {
  const fts = buildFtsClause(query, mode);
  if (!fts) return [];
  const { orderBy, orderArgs } = buildRankedOrder(query, FTS_SEARCH_COLUMNS);
  const result = await db.execute({
    sql: `SELECT id FROM apps_fts WHERE apps_fts MATCH ? ORDER BY ${orderBy}`,
    args: [fts.match, ...orderArgs],
  });
  return result.rows.map((row) => String(row.id));
}

describe("buildRankedOrder", () => {
  it("puts the app people mean above shorter names that merely contain the word", async () => {
    const ids = await search("browser");
    // Both well-known browsers come before the two packages named after the word.
    expect(ids.slice(0, 2).toSorted()).toEqual(["chromium", "firefox"]);
    expect(ids.slice(2)).toEqual(["browsers", "browserify"]);
  });

  it("puts an app picked for a term above one that only has it in its name", async () => {
    expect((await search("photoshop")).slice(0, 2)).toEqual(["gimp", "photoshop-cs6"]);
    expect((await search("video editor"))[0]).toBe("kdenlive");
  });

  it("keeps a name equal to the query first, however prominent the others are", async () => {
    expect((await search("zoom")).slice(0, 2)).toEqual(["zoom", "zoom-player"]);
  });

  it("finds an app by a word only its keywords have, whatever the accents", async () => {
    expect(await search("editeur de texte")).toEqual(["text-editor"]);
    expect(await search("mozilla")).toEqual(["firefox"]);
  });

  it("only keeps the apps with every word, unless asked for any", async () => {
    expect(await search("video editor")).toEqual(["kdenlive", "video-editor-9000"]);
    expect(await search("video editor", "any")).toEqual(
      expect.arrayContaining(["kdenlive", "video-player", "text-editor", "zoom"]),
    );
  });

  it("counts a word too short to look up when ordering", async () => {
    // "qt" can't be searched; "obs qt" still prefers the match that mentions it.
    expect((await search("obs qt"))[0]).toBe("obs");
    expect(await search("obs qt")).toContain("obs-cli");
  });

  it("orders the same way on apps' own columns, for a search with a filter", async () => {
    const fts = buildFtsClause("browser", "all");
    const { orderBy, orderArgs } = buildRankedOrder("browser", APPS_SEARCH_COLUMNS);
    const result = await db.execute({
      sql: `SELECT id FROM apps WHERE ${fts?.where} ORDER BY ${orderBy}`,
      args: [...(fts?.whereArgs ?? []), ...orderArgs],
    });
    expect(result.rows.map((row) => String(row.id))).toEqual(await search("browser"));
  });

  it("binds one argument per placeholder", () => {
    const { orderBy, orderArgs } = buildRankedOrder("one two three", FTS_SEARCH_COLUMNS);
    expect(orderBy.split("?").length - 1).toBe(orderArgs.length);
  });
});
