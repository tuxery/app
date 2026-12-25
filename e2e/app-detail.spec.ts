import { test, expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

/** The tooltip text a `HoverTip` trigger carries (focusable triggers, on the product page). */
async function tipText(_page: Page, trigger: Locator): Promise<string> {
  return (
    (await trigger.locator("xpath=ancestor-or-self::button[1]").getAttribute("data-hovertip")) ?? ""
  );
}

// Ids that carry a Flatpak or Snap package use that package's own
// globally-unique name/appId directly (Snap preferred — see catalog's
// match/group.ts's buildAppId), no "source:" prefix; Calligra Plan has
// neither, so it still falls back to "source:appId".
const FIREFOX = "/app/firefox/";
// Flatsweep: listed on Flathub alone, so Flathub is its only rating. Not a GOG
// title: GOG's cache is private, so CI's dataset has none (catalog's
// src/sources/_shared/cache-path.ts).
const FLATSWEEP = "/app/io.github.giantpinkrobots.flatsweep/";
// LibreOffice no longer carries suite_json in the live dataset (re-verified
// 2026-09-18) — Calligra is the current real example of a suite main app
// with a component.
const CALLIGRA_MAIN = "/app/org.kde.calligra/";
const CALLIGRA_PLAN = "/app/deb-debian%3Acalligraplan/";
// AppEditor: a real elementary OS app listed on both Flathub and AppCenter
// with two genuinely different ratings — the one app in the real dataset
// most well-known apps don't have (they're only rated on Flathub), needed
// to exercise UnifiedRating's per-source breakdown at all.
const APP_EDITOR = "/app/com.github.donadigo.appeditor/";
/** Picks a system in the settings and waits for it to be saved. */
async function chooseSystem(page: Page, name: string, id: string): Promise<void> {
  await page.goto("/settings/?tab=os");
  await page.getByRole("button", { name, exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("tuxery:settings")), { timeout: 15_000 })
    .toContain(`"osId":"${id}"`);
}

test("the header leads with one install button, named after what a click can do @private-caches", async ({
  page,
}) => {
  await page.goto(FIREFOX);
  const header = page.locator("section.product-hero");
  // No system chosen: Flathub is put forward, and a click can start it.
  await expect(header.getByRole("link", { name: "Install", exact: true })).toHaveAttribute(
    "href",
    "appstream://org.mozilla.firefox",
  );
  await expect(header.getByRole("button", { name: "Help me choose" })).toBeVisible();
  await expect(header.getByRole("button", { name: "Copy command" })).toBeVisible();
  await expect(header.getByText("Flathub · works on every distribution")).toBeVisible();
  // Flathub may still have to be set up: said next to the buttons, not
  // behind another button.
  await expect(header.getByText("First time using Flathub?")).toBeVisible();
  await expect(header.getByRole("button", { name: "How to install" })).toHaveCount(0);

  await chooseSystem(page, "Ubuntu", "ubuntu");
  await page.goto(FIREFOX);
  // The system applies client-side after load: these wait for it.
  await expect(header.getByText("From Ubuntu itself")).toBeVisible();
  await expect(header.getByRole("link", { name: "Install", exact: true })).toHaveAttribute(
    "href",
    "apt:firefox",
  );
  await expect(header.getByRole("button", { name: "Copy command" })).toBeVisible();
  // Nothing to set up for Ubuntu's own package.
  await expect(header.getByText(/^First time using/)).toHaveCount(0);
});

test("the one-time setup is one link away from the buttons, in the assistant's last step @private-caches", async ({
  page,
}) => {
  await page.goto(FIREFOX);
  const dialog = page.getByRole("dialog", { name: "Install Firefox, step by step" });
  await page.getByRole("button", { name: "See what to do" }).click();
  await expect(dialog.getByRole("heading", { name: "Install Firefox from Flathub" })).toBeVisible();
  await expect(dialog.getByText("Flatpak has to know where Flathub is")).toBeVisible();
  await expect(dialog.getByText("flatpak install flathub org.mozilla.firefox")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open in your software center" })).toHaveAttribute(
    "href",
    "appstream://org.mozilla.firefox",
  );

  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect(dialog).toBeHidden();
});

test('"Help me choose" asks one question per step, down to another edition\'s page', async ({
  page,
}) => {
  await page.goto(FIREFOX);
  await page.getByRole("button", { name: "Help me choose" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Install Firefox, step by step" });
  // The system isn't known: it is the first question, and Next waits for it.
  await expect(dialog.getByRole("heading", { name: "Which Linux do you use?" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Next" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Debian", exact: true }).click();
  await dialog.getByRole("button", { name: "Next" }).click();

  // The next question, whichever it is: the edition when the product has several.
  await expect(
    dialog.getByRole("heading", { name: /^(Which edition\?|Where do you want to get it from\?)$/ }),
  ).toBeVisible();
  const edition = dialog.getByRole("heading", { name: "Which edition?" });
  // Catalog datasets published before product families carry no editions.
  test.skip((await edition.count()) === 0, "dataset predates catalog's product families");
  const esr = dialog.getByRole("button", { name: /^ESR/ });
  await esr.click();
  await expect(esr).toHaveAttribute("aria-pressed", "true");
  // The next question is the version when ESR has several, else the source.
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(
    dialog.getByRole("heading", { name: /^(Which version\?|Where do you want to get it from\?)$/ }),
  ).toBeVisible();
  // Every step can be opened from the guide: straight to the last one.
  await dialog.locator("ol button").last().click();
  // Debian ships Firefox ESR itself.
  await expect(dialog.getByRole("heading", { name: "Install Firefox from Debian" })).toBeVisible();
  await expect(dialog.getByText("sudo apt install firefox-esr")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open the page of Firefox ESR" })).toHaveAttribute(
    "href",
    "/app/firefox/esr/",
  );
});

test("a single-source rated app's tooltip still prefixes the figure with its source @private-caches", async ({
  page,
}) => {
  await page.goto(FLATSWEEP);
  const rating = page.getByText(/\d\.\d \(\d/).first();
  await expect(rating).toBeVisible();
  // Shape only, not the figures — the rating and its vote count move with
  // every dataset refresh, and the prefix is what this test is about.
  expect(await tipText(page, rating)).toMatch(/^ODRS \(Flathub\): ★ \d\.\d \([\d,]+\)$/);
  await rating.hover();
  await expect(page.locator("[popover]:popover-open")).toHaveText(/^ODRS \(Flathub\): ★/);
});

test("Flathub and AppCenter share one ODRS row in the tooltip, since they carry the same votes @private-caches", async ({
  page,
}) => {
  await page.goto(APP_EDITOR);
  const rating = page.getByText(/\d\.\d \(\d/).first();
  await expect(rating).toBeVisible();
  expect(await tipText(page, rating)).toMatch(
    /^ODRS \(Flathub and elementary AppCenter\): ★ \d\.\d \([\d,]+\)$/,
  );
});

test("a Flathub-verified app says so next to its developer and on its Flathub row @private-caches", async ({
  page,
}) => {
  await page.goto(FIREFOX);
  await expect(
    page.getByTitle("Flathub has checked who publishes this app").getByText("Verified developer"),
  ).toBeVisible();
  await expect(page.getByText("Made by Mozilla")).toBeVisible();

  await page.getByRole("tab", { name: /All ways to install/ }).click();
  const flathub = page
    .getByRole("list", { name: "Ways to install" })
    .getByRole("listitem")
    .filter({ has: page.getByText("Flathub", { exact: true }) });
  await expect(flathub.getByText("Official, verified")).toBeVisible();
});

test("an unverified app says nothing about verification @private-caches", async ({ page }) => {
  // LM Studio: on Flathub but not in its "verified" collection.
  await page.goto("/app/ai.lmstudio.lm-studio/");
  await expect(page.getByText("Verified developer")).toHaveCount(0);
  await page.getByRole("tab", { name: /All ways to install/ }).click();
  await expect(page.getByText("Official, verified")).toHaveCount(0);
});

test('"Is this your app?" links to the claim explainer, personalized with the app\'s name, and back again @private-caches', async ({
  page,
}) => {
  await page.goto(FIREFOX);
  // With Tuxery's own links, in the last tab.
  await page.getByRole("tab", { name: "Links and sources" }).click();
  await page.getByRole("link", { name: /Is this your app\?/ }).click();

  await expect(page).toHaveURL("/claim/?app=firefox");
  await expect(page.getByRole("heading", { name: "Claim Firefox" })).toBeVisible();
  await expect(page.getByText("User accounts")).toBeVisible();

  await page.getByRole("link", { name: "← Back to Firefox" }).click();
  await expect(page).toHaveURL(FIREFOX);
});

test("the claim page falls back to a generic heading with no ?app given", async ({ page }) => {
  await page.goto("/claim/");
  await expect(page.getByRole("heading", { name: "Claim your app's page" })).toBeVisible();
});

test("suite navigation: main app lists its components, and a component links back @private-caches", async ({
  page,
}) => {
  await page.goto(CALLIGRA_MAIN);
  await expect(page.getByRole("heading", { name: "What's in Calligra" })).toBeVisible();
  await page.getByRole("link", { name: "Calligra Plan" }).click();

  await expect(page).toHaveURL(new RegExp(CALLIGRA_PLAN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  const backLink = page.getByRole("link", { name: /Part of Calligra/ });
  await expect(backLink).toBeVisible();
  await backLink.click();
  await expect(page).toHaveURL(new RegExp(CALLIGRA_MAIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("a product page lists its relations and add-ons, linking related products", async ({
  page,
}) => {
  await page.goto(FIREFOX);
  const forks = page.getByRole("heading", { name: "Forks of Firefox" });
  // Catalog datasets published before product families carry neither.
  test.skip((await forks.count()) === 0, "dataset predates catalog's product families");

  // Firefox's curated forks (catalog's config/family-relations.json), as cards.
  await expect(page.getByRole("link").filter({ hasText: "LibreWolf" }).first()).toHaveAttribute(
    "href",
    /^\/app\/[^/]+\/$/,
  );
  // Then the same category's apps.
  await expect(page.getByRole("heading", { name: "More in Web Browsers" })).toBeVisible();

  // Hundreds of language packs, in their own tab, collapsed by kind with
  // their full count.
  await page.getByRole("tab", { name: "Add-ons" }).click();
  await expect(page.getByRole("heading", { name: "Add-ons", exact: true })).toBeVisible();
  const languagePacks = page.locator("summary", { hasText: /^Language packs \(\d+\)$/ });
  await expect(languagePacks).toBeVisible();
  await languagePacks.click();
  await expect(page.getByText(/^The 100 found in the most sources, out of \d+\.$/)).toBeVisible();
});

test("an edition has its own page, which names it and lists its own ways to install", async ({
  page,
}) => {
  const response = await page.goto("/app/firefox/esr/");
  // Catalog datasets published before product families carry no editions.
  test.skip(!/\/app\/firefox\/esr\/$/.test(response?.url() ?? ""), "dataset has no Firefox ESR");
  await expect(
    page.locator("section.product-hero").getByText("ESR", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "See Firefox Standard" })).toHaveAttribute(
    "href",
    "/app/firefox/",
  );
  await page.getByRole("tab", { name: /All ways to install/ }).click();
  await expect(page.getByText("sudo apt install firefox-esr").first()).toBeVisible();

  // A path naming no release line of this product goes back to its page.
  await page.goto("/app/firefox/no-such-edition/");
  await expect(page).toHaveURL(/\/app\/firefox\/$/);
});

test("the license and latest release show on the default build only @private-caches", async ({
  page,
}) => {
  await page.goto("/app/firefox/");
  // Links to what the license lets you do, in the licenses guide.
  await expect(page.getByRole("link", { name: "What this license lets you do" })).toHaveAttribute(
    "href",
    "/docs/open-source-licenses/#mpl-20",
  );
  await expect(page.getByText("Latest release", { exact: true })).toBeVisible();

  // An edition the Flathub release date doesn't describe: no date.
  await page.goto("/app/firefox/esr/");
  await expect(page.getByRole("link", { name: "What this license lets you do" })).toBeVisible();
  await expect(page.getByText("Latest release", { exact: true })).toHaveCount(0);
});

test("the screenshots open in a viewer, from the header's picture and from a tile @private-caches", async ({
  page,
}) => {
  await page.goto(FIREFOX);
  const viewer = page.getByRole("dialog", { name: "Firefox screenshots" });
  await page
    .getByRole("button", { name: /^Open screenshot 1 of \d+ of Firefox$/ })
    .first()
    .click();
  await expect(viewer.getByRole("img", { name: /^Screenshot 1 of / })).toBeVisible();
  await viewer.getByRole("button", { name: "Next screenshot" }).click();
  await expect(viewer.getByRole("img", { name: /^Screenshot 2 of / })).toBeVisible();
  await viewer.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect(viewer).toBeHidden();
  // Where the pictures come from, when the dataset says so.
  const credit = page.getByText(/^Screenshots? from /);
  if ((await credit.count()) > 0) await expect(credit.first()).toBeVisible();
});
