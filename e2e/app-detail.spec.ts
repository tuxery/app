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

/** Unfolds the full table of ways to install. */
async function showAllWays(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Show (all \d+ ways|its details)/ }).click();
}

test("the header has one install button and a helper, and names where the app comes from @private-caches", async ({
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
  await expect(header.getByText("By Mozilla · from Flathub")).toBeVisible();
  // No terminal command up here: the helper has it.
  await expect(header.getByRole("button", { name: /Copy/ })).toHaveCount(0);
  // Flathub may still have to be set up: said next to the buttons.
  await expect(header.getByText("First time using Flathub?")).toBeVisible();

  await chooseSystem(page, "Ubuntu", "ubuntu");
  await page.goto(FIREFOX);
  // The system applies client-side after load: these wait for it.
  // Ubuntu's own store puts Snap first, and so does the page.
  await expect(header.getByText("By Mozilla · from Snap Store")).toBeVisible();
  await expect(header.getByRole("button", { name: "Install", exact: true })).toBeVisible();
  // Nothing to set up: Snap comes with Ubuntu.
  await expect(header.getByText(/^First time using/)).toHaveCount(0);
});

test("the figures under the header are plain words, and the facts sit in a dictionary @private-caches", async ({
  page,
}) => {
  await page.goto(FIREFOX);
  const glance = page.getByRole("list", { name: "At a glance" });
  await expect(glance.getByText("Free software")).toBeVisible();
  await expect(glance.getByText(/^\d\.\d out of 5$/)).toBeVisible();
  await expect(glance.getByText("suitable for")).toBeVisible();

  await expect(page.getByRole("heading", { name: "In short" })).toBeVisible();
  await expect(page.getByText("Made by Mozilla")).toBeVisible();

  const info = page.locator("aside");
  await expect(info.getByRole("heading", { name: "Information" })).toBeVisible();
  await expect(info.getByText("Developer", { exact: true })).toBeVisible();
  // The rest of the facts are one click away, in a second list of the
  // same kind (which ones depends on the app).
  await expect(info.locator("dl")).toHaveCount(1);
  await info.getByRole("button", { name: "More details" }).click();
  await expect(info.getByRole("button", { name: "Fewer details" })).toBeVisible();
  await expect(info.locator("dl")).toHaveCount(2);
});

test("a long description is folded until asked for", async ({ page }) => {
  await page.goto(FIREFOX);
  const more = page.getByRole("button", { name: "Read more" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(page.getByRole("button", { name: "Show less" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

test("the one-time setup is one link away from the buttons, in the helper @private-caches", async ({
  page,
}) => {
  await page.goto(FIREFOX);
  const dialog = page.getByRole("dialog", { name: "Help me choose how to install Firefox" });
  await page.getByRole("button", { name: "See what to do" }).click();
  await expect(dialog.getByText("From Flathub.")).toBeVisible();
  await expect(dialog.getByText("Flatpak has to know where Flathub is")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Install Firefox" })).toHaveAttribute(
    "href",
    "appstream://org.mozilla.firefox",
  );

  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect(dialog).toBeHidden();
});

test('"Help me choose" has everything picked already, and each answer changes in the same pop-up @private-caches', async ({
  page,
}) => {
  await page.goto(FIREFOX);
  await page.getByRole("button", { name: "Help me choose" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Help me choose how to install Firefox" });
  await expect(dialog.getByRole("heading", { name: "Install Firefox" })).toBeVisible();

  // Nothing to answer first: one button installs, and no setup is in the way.
  await expect(dialog.getByRole("link", { name: "Install Firefox" })).toHaveAttribute(
    "href",
    "appstream://org.mozilla.firefox",
  );
  await expect(dialog.getByText("Flatpak has to know where Flathub is")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Nothing happened?" }).click();
  await expect(dialog.getByText("Flatpak has to know where Flathub is")).toBeVisible();

  // The system can be said right there, and is remembered. Asking for
  // help never ends on a command: the click stays, from a store.
  await dialog.getByRole("button", { name: "Change: Your computer" }).click();
  await dialog.getByRole("radio", { name: "Fedora", exact: true }).check();
  await expect(dialog.getByRole("link", { name: "Install Firefox" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("tuxery:settings")))
    .toContain('"osId":"fedora"');

  // A line to paste is one answer away.
  await dialog.getByRole("button", { name: "Change: How" }).click();
  await dialog.getByRole("radio", { name: /^With a line to paste/ }).check();
  await expect(dialog.getByText("From Fedora.")).toBeVisible();
  await expect(dialog.getByText("sudo dnf install firefox")).toBeVisible();

  // The other editions and versions are picked right there, without
  // leaving the page: Debian has Firefox ESR itself.
  const which = dialog.getByRole("button", { name: "Change: Which one" });
  if ((await which.count()) > 0) {
    await dialog.getByRole("button", { name: "Change: Your computer" }).click();
    await dialog.getByRole("radio", { name: "Debian", exact: true }).check();
    await which.click();
    await dialog.getByRole("radio", { name: "ESR", exact: true }).check();
    await expect(dialog.getByText("sudo apt install firefox-esr")).toBeVisible();
    await expect(page).toHaveURL(FIREFOX);
  }

  // And the whole list is one link away.
  await dialog.getByRole("button", { name: /^See all \d+ ways to install$/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("list", { name: "Ways to install" })).toBeVisible();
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
    page.getByTitle("Flathub has checked who publishes this app").getByText("Verified"),
  ).toBeVisible();

  await showAllWays(page);
  const flathub = page
    .getByRole("list", { name: "Ways to install" })
    .getByRole("listitem")
    .filter({ has: page.getByText("Flathub", { exact: true }) });
  await expect(flathub.getByText("Verified", { exact: true })).toBeVisible();
});

test("an unverified app says nothing about verification @private-caches", async ({ page }) => {
  // LM Studio: on Flathub but not in its "verified" collection.
  await page.goto("/app/ai.lmstudio.lm-studio/");
  await expect(page.getByTitle(/^Flathub has checked who publishes/)).toHaveCount(0);
  await showAllWays(page);
  await expect(
    page.getByRole("list", { name: "Ways to install" }).getByText("Verified", { exact: true }),
  ).toHaveCount(0);
});

test('"Is this your app?" links to the claim explainer, personalized with the app\'s name, and back again @private-caches', async ({
  page,
}) => {
  await page.goto(FIREFOX);
  // With Tuxery's own links, at the foot of the page.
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

  // Hundreds of language packs, at the foot of the page: one button per
  // kind with its full count, which opens the list.
  const languagePacks = page.getByRole("button", { name: /^Language packs \d+$/ });
  await expect(languagePacks).toBeVisible();
  await languagePacks.click();
  await expect(page.getByText(/^The 100 found in the most sources, out of \d+\.$/)).toBeVisible();
});

test("the sidebar's links open the folded parts they lead to", async ({ page }) => {
  await page.goto(FIREFOX);
  const sources = page.locator("#sources");
  const places = sources.getByRole("list", { name: "Places" });
  await expect(places).toBeHidden();
  await page.getByRole("button", { name: "Where this comes from" }).click();
  await expect(places).toBeVisible();
});

test("a product has one page: its editions are picked from it, and their old addresses lead back", async ({
  page,
}) => {
  // The address an edition used to have.
  await page.goto("/app/firefox/esr/");
  await expect(page).toHaveURL(/\/app\/firefox\/$/);
  // So does a path naming no edition at all.
  await page.goto("/app/firefox/no-such-edition/");
  await expect(page).toHaveURL(/\/app\/firefox\/$/);

  const info = page.locator("aside");
  const esr = info.getByRole("button", { name: "ESR", exact: true });
  // Catalog datasets published before product families carry no editions.
  test.skip((await esr.count()) === 0, "dataset has no Firefox ESR");
  // The sidebar says which edition the page is about, and opens the helper
  // on another one.
  await expect(info.getByText("Standard", { exact: true })).toBeVisible();
  await esr.click();
  const dialog = page.getByRole("dialog", { name: "Help me choose how to install Firefox" });
  await dialog.getByRole("button", { name: "Change: Which one" }).click();
  await expect(dialog.getByRole("radio", { name: "ESR", exact: true })).toBeChecked();
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();

  // The table of ways to install holds every edition too.
  await showAllWays(page);
  await page
    .getByRole("group", { name: "Edition and version" })
    .getByRole("button", { name: "ESR", exact: true })
    .click();
  await expect(page.getByText("sudo apt install firefox-esr").first()).toBeVisible();
});

test("the license links to what it lets you do, and the latest release is dated @private-caches", async ({
  page,
}) => {
  await page.goto("/app/firefox/");
  // In the licenses guide.
  await expect(page.getByRole("link", { name: "What this license lets you do" })).toHaveAttribute(
    "href",
    "/docs/open-source-licenses/#mpl-20",
  );
  await expect(page.getByText("Latest release", { exact: true })).toBeVisible();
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
