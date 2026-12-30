import { test, expect, type BrowserContext, type Page } from "@playwright/test";

// The whole life of an account, against a stand-in brig·id server that
// signs everyone in as the same person (see playwright.accounts.config.ts).
// One account for the file, so the tests run in order and the last one
// deletes it.
test.describe.configure({ mode: "serial" });

const SETTINGS_KEY = "tuxery:settings";
const FLAG_KEY = "tuxery:account";

/** Every request this browser makes about accounts, as "METHOD /path/". */
function accountRequests(context: BrowserContext): string[] {
  const seen: string[] = [];
  context.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/account/") || pathname.startsWith("/auth/")) {
      seen.push(`${request.method()} ${pathname}`);
    }
  });
  return seen;
}

const storedSettings = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), SETTINGS_KEY);

const signedInHeading = (page: Page) =>
  page.getByRole("heading", { name: "Saved in your account" });

/** Settings as a browser that hid Snap and picked the light theme has them. */
async function startWithLocalSettings(context: BrowserContext) {
  await context.addInitScript((key) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(
      key,
      JSON.stringify({
        theme: "light",
        osId: "ubuntu",
        installGroups: [{ id: "Snap", label: "Snap", shown: "off", specialRepos: [] }],
      }),
    );
  }, SETTINGS_KEY);
}

test("someone who never signed in gets no cookie, no account request and no account icon", async ({
  page,
  context,
}) => {
  const requests = accountRequests(context);
  await page.goto("/settings/");
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await page.goto("/docs/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await expect(page.getByRole("banner").getByRole("link", { name: "Your account" })).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});

test("the document that names Tuxery to the brig·id server is public and holds no private key", async ({
  request,
  baseURL,
}) => {
  const response = await request.get("/oauth-client-metadata.json");
  expect(response.status()).toBe(200);
  const document = await response.json();
  expect(document.client_id).toBe(`${baseURL}/oauth-client-metadata.json`);
  expect(document.redirect_uris).toEqual([`${baseURL}/auth/callback/`]);
  expect(document.scope).toBe("openid");
  expect(document.jwks.keys).toHaveLength(1);
  expect(document.jwks.keys[0].d).toBeUndefined();
});

test("signing in from the settings puts this browser's settings in the empty account", async ({
  page,
  context,
}) => {
  await startWithLocalSettings(context);
  const requests = accountRequests(context);
  await page.goto("/settings/");
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes("/api/account/settings/") && response.request().method() === "POST",
  );
  await page.getByRole("link", { name: "Sign in", exact: true }).click();

  await expect(page).toHaveURL(/\/account\/$/);
  await expect(signedInHeading(page)).toBeVisible();
  expect((await saved).status()).toBe(200);
  expect(await page.evaluate((key) => localStorage.getItem(key), FLAG_KEY)).not.toBeNull();
  await expect(page.getByRole("banner").getByRole("link", { name: "Your account" })).toBeVisible();

  // Only the session cookie stays, and a script can't read it.
  const cookies = await context.cookies();
  expect(cookies.map((cookie) => cookie.name)).toEqual(["__Host-tuxery-session"]);
  expect(cookies[0]).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  expect(requests).toContain("GET /auth/sign-in/");
});

test("a second browser signing in takes the account's settings, and keeps them after signing out", async ({
  page,
}) => {
  await page.goto("/settings/");
  expect((await storedSettings(page))?.theme ?? "system").not.toBe("light");

  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(signedInHeading(page)).toBeVisible();
  await expect.poll(async () => (await storedSettings(page)).theme).toBe("light");
  const snap = (await storedSettings(page)).installGroups.find(
    (group: { id: string }) => group.id === "Snap",
  );
  expect(snap.shown).toBe("off");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You don't need an account to use Tuxery.")).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), FLAG_KEY)).toBeNull();
  expect((await storedSettings(page)).theme).toBe("light");
  await expect(page.getByRole("banner").getByRole("link", { name: "Your account" })).toHaveCount(0);
});

test("a change made while signed in is saved in the account without a Save button", async ({
  page,
}) => {
  await page.goto("/auth/sign-in/");
  await expect(signedInHeading(page)).toBeVisible();
  await page.goto("/settings/?tab=display");
  await expect(page.getByText("Signed in.")).toBeVisible();

  const saved = page.waitForResponse(
    (response) =>
      response.url().includes("/api/account/settings/") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Dark", exact: true }).first().click();
  expect((await saved).status()).toBe(200);

  const answer = await page.request.get("/api/account/");
  expect((await answer.json()).settings.theme).toBe("dark");
  expect(answer.headers()["cache-control"]).toBe("no-store");
});

test("another site can't sign someone out or change their settings", async ({ page }) => {
  await page.goto("/auth/sign-in/");
  await expect(signedInHeading(page)).toBeVisible();

  const headers = { Origin: "https://elsewhere.example" };
  expect((await page.request.post("/auth/sign-out/", { headers })).status()).toBe(403);
  expect(
    (
      await page.request.post("/api/account/settings/", {
        headers,
        data: { theme: "light", formats: {} },
      })
    ).status(),
  ).toBe(403);
  expect((await (await page.request.get("/api/account/")).json()).signedIn).toBe(true);
});

test("coming back without signing in says so, and signs nobody in", async ({ page }) => {
  await page.goto("/account/?error=cancelled");
  await expect(page.getByText("You came back without signing in.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();

  // An answer to a sign-in this browser never started.
  await page.goto("/auth/callback/?code=made-up&state=made-up");
  await expect(page).toHaveURL(/\/account\/\?error=expired$/);
  expect((await (await page.request.get("/api/account/")).json()).signedIn).toBe(false);
});

test("deleting the account removes it for good and signs this browser out", async ({ page }) => {
  await page.goto("/auth/sign-in/");
  await expect(signedInHeading(page)).toBeVisible();

  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByRole("button", { name: "Yes, delete my account" }).click();
  await expect(page.getByText("Your account was deleted.")).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), FLAG_KEY)).toBeNull();
  expect((await (await page.request.get("/api/account/")).json()).signedIn).toBe(false);

  // Signing in again starts a new, empty account.
  await page.goto("/auth/sign-in/");
  await expect(signedInHeading(page)).toBeVisible();
  const answer = await (await page.request.get("/api/account/")).json();
  expect(answer.signedIn).toBe(true);
});
