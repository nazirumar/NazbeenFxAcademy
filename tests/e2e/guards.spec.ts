import { expect, test } from "@playwright/test";

/**
 * Protected routes redirect unauthenticated visitors to the login page with a
 * callback URL — enforced by src/proxy.ts before any page code runs.
 */
test.describe("route protection (unauthenticated)", () => {
  test("dashboard redirects to login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fdashboard/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("admin redirects to login", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fadmin/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("nested dashboard routes redirect to login", async ({ page }) => {
    await page.goto("/dashboard/journal");
    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fdashboard%2Fjournal/);
  });

  test("a forged session cookie does not grant dashboard access", async ({ page, context }) => {
    // The proxy only checks cookie presence (it is edge-safe by design). A
    // forged cookie passes the proxy but is rejected by the server-side
    // session validation in the dashboard layout.
    await context.addCookies([
      {
        name: "authjs.session-token",
        value: "forged-cookie-value-for-proxy-test",
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fdashboard/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });
});
