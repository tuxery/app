import { test, expect } from "@playwright/test";

test("a category on /categories leads to the category's own page, with its apps", async ({
  page,
}) => {
  await page.goto("/categories/");
  await expect(page.getByRole("heading", { name: "Categories" })).toBeVisible();

  const firstCategory = page.locator("main section h3 a").first();
  const categoryName = await firstCategory.locator(".font-bold").innerText();
  await firstCategory.click();

  await expect(page).toHaveURL(/\/categories\/[a-z0-9-]+\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(categoryName);
  await expect(page.locator("a[href^='/app/']").first()).toBeVisible();
});

test("/categories lists AI in its own group, and its name leads to its page", async ({ page }) => {
  await page.goto("/categories/");
  await expect(page.getByRole("heading", { name: "Artificial intelligence" })).toBeVisible();
  await page.locator("main section h3 a[href='/categories/ai/']").click();

  await expect(page).toHaveURL(/\/categories\/ai\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("AI");
  await expect(page.locator("a[href^='/app/']").first()).toBeVisible();
});

test("the To Classify category shows a 'suggest a category' banner, not shown on a real category", async ({
  page,
}) => {
  await page.goto("/browse/?category=To+Classify");
  const banner = page.getByText("holds everything that has no category yet");
  await expect(banner).toBeVisible();
  await expect(page.getByRole("link", { name: "Suggest a category" })).toHaveAttribute(
    "href",
    "/feedback/?from=%2Fbrowse%2F%3Fcategory%3DTo%2BClassify&kind=data&topic=category",
  );

  await page.goto("/browse/?category=Productivity");
  await expect(banner).toHaveCount(0);
});

test("a link to a category that was split opens the group listing its parts", async ({ page }) => {
  await page.goto("/browse/?category=Internet+%26+Communication");
  await expect(page).toHaveURL(/\/categories\/#internet$/);
  const group = page.locator("#internet");
  await expect(group.getByRole("link", { name: /^Web Browsers/ })).toBeVisible();
  await expect(group.getByRole("link", { name: /^Messaging & Calls/ })).toBeVisible();
});

test("a product page's breadcrumb leads to its type's and its category's pages @private-caches", async ({
  page,
}) => {
  await page.goto("/app/firefox/");
  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(trail.getByRole("link", { name: "Apps" })).toHaveAttribute("href", "/apps/");
  await expect(trail.getByRole("link", { name: "Web Browsers" })).toHaveAttribute(
    "href",
    "/categories/web-browsers/",
  );
});

test("a category's listing offers its subcategories, and one narrows the results @private-caches", async ({
  page,
}) => {
  await page.goto("/browse/?category=Security");
  const kinds = page.getByRole("navigation", { name: "Kinds of Security" });
  await expect(kinds.getByRole("link", { name: "All", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await kinds.getByRole("link", { name: /^Passwords & Authentication/ }).click();

  await expect(page).toHaveURL(/[?&]sub=Passwords\+%26\+Authentication/);
  await expect(kinds.getByRole("link", { name: /^Passwords & Authentication/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator(".badge", { hasText: "Passwords & Authentication" })).toBeVisible();
  await expect(page.locator("a[href='/app/keepassxc/']")).toBeVisible();
});

test("a subcategory that isn't the category's is ignored", async ({ page }) => {
  await page.goto("/browse/?category=Security&sub=Version+Control");
  await expect(page.locator(".badge", { hasText: "Version Control" })).toHaveCount(0);
  await expect(page.locator("a[href^='/app/']").first()).toBeVisible();
});

test("a link to the former Settings category opens Desktop & Settings", async ({ page }) => {
  await page.goto("/browse/?category=Settings");
  await expect(page).toHaveURL(/\/browse\/\?category=Desktop%20%26%20Settings$/);
  await expect(page.locator(".badge", { hasText: "Desktop & Settings" })).toBeVisible();
});

test("a product page's breadcrumb ends at its subcategory @private-caches", async ({ page }) => {
  await page.goto("/app/keepassxc/");
  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(trail.getByRole("link", { name: "Passwords & Authentication" })).toHaveAttribute(
    "href",
    "/categories/security/passwords-and-authentication/",
  );
});

test("/categories lists each category's subcategories, each leading to its page", async ({
  page,
}) => {
  await page.goto("/categories/");
  const link = page.getByRole("link", { name: "Passwords & Authentication", exact: true });
  await expect(link).toHaveAttribute("href", "/categories/security/passwords-and-authentication/");
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Passwords & Authentication");
});
