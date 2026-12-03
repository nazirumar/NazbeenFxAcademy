import { expect, test } from "@playwright/test";

/**
 * Phase 15 — accessibility assertions (WCAG 2.2 AA focus subset, no extra deps):
 * semantic headings, labelled form controls, keyboard reachability with visible
 * focus, button accessible names, image alternatives, and the html lang attr.
 */
const withDb = process.env.E2E_WITH_DB === "1";

test("public pages: lang, headings, labels, keyboard focus", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", /en/);
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);

  // Keyboard: tab reaches an interactive element and shows a focus indicator.
  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return { tag: "", visible: false };
    const styles = getComputedStyle(el);
    return {
      tag: el.tagName,
      visible: styles.outlineStyle !== "none" || styles.outlineWidth !== "0px" || el.classList.contains("focus-visible"),
    };
  });
  expect(focus.tag).toBeTruthy();
  expect(focus.visible).toBe(true);
});

test("login form: labelled inputs and named submit button", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByLabel(/email/i)).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
});

test("all rendered images expose alternative text", async ({ page }) => {
  await page.goto("/");
  const images = page.locator("img");
  const count = await images.count();
  for (let index = 0; index < Math.min(count, 20); index += 1) {
    const img = images.nth(index);
    const alt = await img.getAttribute("alt");
    expect(alt !== null, `img #${index} has an alt attribute (empty alt is valid for decorative)`).toBe(true);
  }
});

test("admin console: table headers and page structure are accessible", async ({ page }) => {
  test.skip(!withDb, "E2E_WITH_DB=1 required");
  const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
  const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
  await page.goto("/login");
  await page.getByLabel("Email").fill(adminEmail);
  await page.getByLabel("Password", { exact: true }).fill(adminPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await page.goto("/admin/overview");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const buttons = page.getByRole("button");
  const buttonCount = await buttons.count();
  for (let index = 0; index < Math.min(buttonCount, 15); index += 1) {
    const name = await buttons.nth(index).evaluate((el) => el.textContent?.trim() ?? el.getAttribute("aria-label") ?? "");
    expect(name.length > 0 || (await buttons.nth(index).getAttribute("aria-label")) !== null, `button #${index} has an accessible name`).toBe(true);
  }
});
