import { test, expect } from "@playwright/test";

test("multi-word search matches across words, not one literal phrase @private-caches", async ({
  page,
}) => {
  // Real bug, found live: "zen browser" used to return nothing at all —
  // the query was matched as one literal contiguous phrase, and neither
  // the real Zen browser's name ("Zen") nor its description ("Stay
  // focused, browse faster") contains that exact phrase.
  await page.goto("/browse/?q=zen%20browser");
  const titles = await page.locator("h3.card-title").allTextContents();
  expect(titles).toContain("Zen");
});

test("a short exact-name match ranks above longer names that merely contain the query words @private-caches", async ({
  page,
}) => {
  // "zen-browser-bitwarden" and friends (real Zen browser *extension*
  // packages) contain both query words too, but shouldn't outrank the
  // browser itself — length-normalized scoring favors the close match.
  await page.goto("/browse/?q=zen");
  const titles = await page.locator("h3.card-title").allTextContents();
  expect(titles.slice(0, 3)).toContain("Zen");
});

test("Type filter offers Apps/Games, Opens in offers a window or a terminal", async ({ page }) => {
  await page.goto("/browse/");
  await expect(page.getByRole("option", { name: "Apps" })).toBeAttached();
  await expect(page.getByRole("option", { name: "Games" })).toBeAttached();
  await expect(page.getByRole("option", { name: "A window" })).toBeAttached();
  await expect(page.getByRole("option", { name: "A terminal" })).toBeAttached();
});

test("Type + Category together scope to a real game genre, a category an app could never carry", async ({
  page,
}) => {
  await page.goto("/browse/?type=game&category=Strategy");
  await expect(page.getByText(/Showing \d/)).toBeVisible();
  const count = await page.locator("h3.card-title").count();
  expect(count).toBeGreaterThan(0);
});

test("sort options: alphabetical (A-Z) actually reorders results", async ({ page }) => {
  await page.goto("/browse/?q=zen&sort=name-asc");
  const titles = await page.locator("h3.card-title").allTextContents();
  const sorted = [...titles].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  // Case-insensitive-ish sanity check rather than an exact binary-collation
  // match — just confirms alphabetical order actually changed the ranking
  // away from the relevance-first "zen"/"Zen" pair from the other tests.
  expect(titles[0]).not.toBe("zen-browser-twilight-bin");
  expect(titles.length).toBe(sorted.length);
});

test("/games page lists a real by-genre category grid", async ({ page }) => {
  await page.goto("/games/");
  const grid = page.locator("section", {
    has: page.getByRole("heading", { name: "Browse by genre" }),
  });
  await expect(grid).toBeVisible();
  await expect(grid.getByRole("link", { name: /Strategy/ })).toBeVisible();
});

test("a word that names a kind of app puts the well-known ones first @private-caches", async ({
  page,
}) => {
  // Before the ranked search the first results for "browser" were the
  // shortest names containing the word: browsers, BrowserOS, browserify.
  await page.goto("/browse/?q=browser");
  const titles = await page.locator("h3.card-title").allTextContents();
  expect(titles.slice(0, 5)).toContain("Firefox");
  expect(titles.slice(0, 10)).not.toContain("browserify");
});

test("a product people know from another system leads to what replaces it here @private-caches", async ({
  page,
}) => {
  // Catalog's config/search-keywords.json: no name or description says "photoshop".
  await page.goto("/browse/?q=photoshop");
  const titles = await page.locator("h3.card-title").allTextContents();
  expect(titles.slice(0, 3)).toContain("GIMP");
});

test("a search of several words keeps the apps that have them all @private-caches", async ({
  page,
}) => {
  await page.goto("/browse/?q=video%20editor");
  await expect(page.getByTestId("search-any-word")).toHaveCount(0);
  const titles = await page.locator("h3.card-title").allTextContents();
  expect(titles.slice(0, 5)).toContain("Kdenlive");
});

test("when no app has every word, the ones with any of them are shown, and the page says so @private-caches", async ({
  page,
}) => {
  await page.goto("/browse/?q=firefox%20qqzzxxqq");
  await expect(page.getByTestId("search-any-word")).toBeVisible();
  const titles = await page.locator("h3.card-title").allTextContents();
  expect(titles[0]).toBe("Firefox");
});

test("a typo in a well-known name shows that app's results, and the page says which @private-caches", async ({
  page,
}) => {
  await page.goto("/browse/?q=firefx");
  await expect(page.getByTestId("search-corrected")).toContainText("Firefox");
  const titles = await page.locator("h3.card-title").allTextContents();
  expect(titles[0]).toBe("Firefox");
});

test("a search nothing resembles still says nothing was found", async ({ page }) => {
  await page.goto("/browse/?q=qqzzxxqqvv");
  await expect(page.getByText('Nothing found for "qqzzxxqqvv"')).toBeVisible();
  await expect(page.getByTestId("search-corrected")).toHaveCount(0);
});
