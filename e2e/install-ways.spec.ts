import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * Discord's product page: every Discord build (stable, Canary, ...) is one
 * product. Catalog datasets published before product families named it
 * after the Canary snap (`discord-canary`); newer ones name it after its
 * default build (`discord`). Tries the new id first, so these tests pass
 * on either dataset.
 */
async function gotoDiscord(page: Page): Promise<void> {
  const response = await page.goto("/app/discord/");
  if (response?.status() === 404) await page.goto("/app/discord-canary/");
}

/** Unfolds the full table of ways to install. */
async function openWays(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Show (all \d+ ways|its details)/ }).click();
}

/** The table's row for one source, by the name of the place ("Debian", "AUR"). */
function row(page: Page, place: string): Locator {
  return page
    .getByRole("list", { name: "Ways to install" })
    .getByRole("listitem")
    .filter({ has: page.getByText(place, { exact: true }) })
    .first();
}

// Firefox/Discord/0ad below use their bare Snap name as the app id: a Snap
// or Flatpak package's own name is already unique (see catalog's
// match/group.ts's buildAppId). 0cc-famitracker has neither, so it still
// uses "source:appId".

test("lists one way per source, native package managers with a command to copy @private-caches", async ({
  page,
}) => {
  await page.goto("/app/0ad/");
  // The page shows three ways at most: the whole table is asked for.
  await expect(page.getByRole("list", { name: "Ways to install" })).toHaveCount(0);

  await openWays(page);
  await expect(
    page.getByRole("heading", { name: /^\d+ ways to install 0 A\.D\.|ways to install/ }),
  ).toBeVisible();
  await expect(row(page, "Debian").getByText("sudo apt install 0ad")).toBeVisible();
  await expect(row(page, "Fedora").getByText("sudo dnf install 0ad")).toBeVisible();
});

test("Flathub's row starts the install with appstream://, its one-time setup one click away @private-caches", async ({
  page,
}) => {
  await page.goto("/app/firefox/");
  await openWays(page);
  const flathub = row(page, "Flathub");
  await expect(flathub.getByText("flatpak install flathub org.mozilla.firefox")).toBeVisible();
  await expect(flathub.getByRole("link", { name: "Install", exact: true }).first()).toHaveAttribute(
    "href",
    "appstream://org.mozilla.firefox",
  );

  // No system chosen: Flathub may still have to be added.
  await flathub.getByRole("button", { name: "What to do first" }).click();
  await expect(flathub.getByText("Flatpak has to know where Flathub is")).toBeVisible();
  await expect(flathub.getByRole("link", { name: "See it on Flathub" })).toHaveAttribute(
    "href",
    "https://flathub.org/apps/org.mozilla.firefox",
  );
  await flathub.getByRole("button", { name: "I've already done this" }).click();
  await expect(flathub.getByText("Flatpak has to know where Flathub is")).toHaveCount(0);
});

test("a distribution's package with a real apt: handler (Debian) has it as its install button @private-caches", async ({
  page,
}) => {
  await page.goto("/app/firefox/");
  await openWays(page);
  // Debian ships Firefox ESR, an edition picked above the table.
  await page
    .getByRole("group", { name: "Edition and version" })
    .getByRole("button", { name: "ESR", exact: true })
    .click();
  await expect(
    row(page, "Debian").getByRole("link", { name: "Install", exact: true }),
  ).toHaveAttribute("href", /^apt:/);
});

test("AppImage has a Download button and a helper to set up, not the software center @private-caches", async ({
  page,
}) => {
  await gotoDiscord(page);
  await openWays(page);
  const appimage = row(page, "AppImage");
  await expect(appimage.getByRole("link", { name: "Download" })).toBeVisible();
  await expect(appimage.getByRole("link", { name: "Install", exact: true })).toHaveCount(0);
  await appimage.getByRole("button", { name: "What to do first" }).click();
  await expect(appimage.getByText("Gear Lever", { exact: false }).first()).toBeVisible();
});

test("Snap's setup links to Snapcraft's own install guide instead of an apt-only command @private-caches", async ({
  page,
}) => {
  await gotoDiscord(page);
  await openWays(page);
  const snap = row(page, "Snap Store");
  await snap.getByRole("button", { name: "What to do first" }).click();
  await expect(
    snap.getByRole("link", { name: "https://snapcraft.io/docs/installing-snapd" }),
  ).toBeVisible();
});

test("a source with several builds (the AUR's -bin) keeps the others one click away, and git is its own version @private-caches", async ({
  page,
}) => {
  await page.goto("/app/jan-ai/");
  await openWays(page);
  const aur = row(page, "AUR");
  await expect(aur.getByText("yay -S jan", { exact: true })).toBeVisible();
  await aur.getByRole("button", { name: /^(What to do first|More details)$/ }).click();
  await aur.locator("summary", { hasText: /other builds? from AUR/ }).click();
  await expect(aur.getByText("yay -S jan-bin", { exact: true })).toBeVisible();

  await page
    .getByRole("group", { name: "Edition and version" })
    .getByRole("button", { name: "Git", exact: true })
    .click();
  await expect(row(page, "AUR").getByText("yay -S jan-git", { exact: true })).toBeVisible();
});

test("doing a source's setup once is remembered on later visits", async ({ page }) => {
  await page.goto("/app/pacman-aur%3A0cc-famitracker/");
  // A single way, and nothing a click can start: the button opens the steps.
  await page.getByRole("button", { name: "How to install" }).first().click();
  const dialog = page.getByRole("dialog", { name: /^Help me choose/ });
  await expect(dialog.getByText("yay -S 0cc-famitracker")).toBeVisible();
  await expect(dialog.getByText("Installing from the AUR takes a helper")).toBeVisible();

  await dialog.getByRole("button", { name: "I've already done this" }).click();
  await expect(dialog.getByText("Installing from the AUR takes a helper")).toHaveCount(0);
  const stored = await page.evaluate(() => localStorage.getItem("tuxery:settings"));
  expect(stored).toContain('"id":"arch-aur","label":"AUR helper","activated":"on"');

  await page.reload();
  await page.getByRole("button", { name: "How to install" }).first().click();
  await expect(dialog.getByText("yay -S 0cc-famitracker")).toBeVisible();
  await expect(dialog.getByText("Installing from the AUR takes a helper")).toHaveCount(0);
});

test("with a system chosen, the ways for other distributions fold behind one button @private-caches", async ({
  page,
}) => {
  await page.goto("/settings/?tab=os");
  await page.getByRole("button", { name: "Fedora", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("tuxery:settings")), { timeout: 15_000 })
    .toContain('"osId":"fedora"');

  await page.goto("/app/nicotine-plus/");
  await openWays(page);
  // Fedora's own package first, named as the recommended one.
  const ways = page.getByRole("list", { name: "Ways to install" });
  await expect(ways.getByRole("listitem").first()).toContainText("Recommended for Fedora");
  await expect(row(page, "Flathub")).toBeVisible();
  await expect(ways.getByText("Debian", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: /^Show the .* for other distributions$/ }).click();
  await expect(row(page, "Debian")).toBeVisible();
  await expect(row(page, "Debian")).toContainText("Other distribution");
});
