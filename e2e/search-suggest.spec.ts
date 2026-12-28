import { test, expect } from "@playwright/test";

// Suggestions while typing (`~/components/search-box`): the best-known apps
// whose name matches, from catalog's `searchSuggest` list. Firefox and GIMP
// are among them whatever the caches the catalog was seeded from.

test("typing in the homepage's search suggests apps, and picking one opens its page", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search apps and games" });
  await search.click();
  await search.pressSequentially("fire");

  const firefox = page.getByRole("option", { name: /^Firefox/ }).first();
  await expect(firefox).toBeVisible();
  await expect(search).toHaveAttribute("aria-expanded", "true");
  await firefox.click();
  await expect(page).toHaveURL(/\/app\/firefox\//);
});

test("the arrow keys choose a suggestion for Enter; Enter alone searches", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search apps and games" });
  await search.click();
  await search.pressSequentially("gimp");
  await expect(page.getByRole("option").first()).toBeVisible();

  await search.press("ArrowDown");
  await expect(search).toHaveAttribute("aria-activedescendant", /-0$/);
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await search.press("ArrowUp");
  await expect(search).not.toHaveAttribute("aria-activedescendant");

  await search.press("Enter");
  await expect(page).toHaveURL(/\/browse\/\?q=gimp/);
});

test("Escape closes the suggestions, and the header's search has them too", async ({ page }) => {
  await page.goto("/docs/faq/");
  const search = page.getByRole("combobox", { name: "Search Tuxery" });
  await search.click();
  await search.pressSequentially("fire");
  await expect(page.getByRole("option").first()).toBeVisible();

  await search.press("Escape");
  await expect(page.getByRole("option").first()).toBeHidden();
  await expect(search).toHaveAttribute("aria-expanded", "false");
});

test("a kind of app, or a product from another system, suggests the apps people mean", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search apps and games" });
  await search.click();
  // No app of these is named so: catalog's editors picked them for the word.
  await search.pressSequentially("browser");
  await expect(page.getByRole("option").first()).toHaveText(/^Firefox/);
  await search.fill("");
  await search.pressSequentially("photoshop");
  await expect(page.getByRole("option").first()).toHaveText(/^GIMP/);
});

test("a typo still suggests the app it is one letter from", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search apps and games" });
  await search.click();
  await search.pressSequentially("firfo");
  await expect(page.getByRole("option", { name: /^Firefox/ }).first()).toBeVisible();
});

test("Enter on the suggestion the arrow keys chose opens that app", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search apps and games" });
  await search.click();
  await search.pressSequentially("gimp");
  await expect(page.getByRole("option", { name: /^GIMP/ }).first()).toBeVisible();
  await search.press("ArrowDown");
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/app\/gimp\//);
});
