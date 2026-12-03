import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 14 E2E (E2E_WITH_DB=1): admin consoles render real data with honest
 * empty states; unauthorized users are redirected; financial truth copy holds.
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";

test.skip(!withDb, "E2E_WITH_DB=1 is required for phase 14 tests");

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

test("admin operations consoles render", async ({ page }) => {
  await login(page, adminEmail, adminPassword);
  await page.goto("/admin/overview");
  await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible();
  await expect(page.getByText(/Pending payments are never counted/i).first()).toBeVisible();
  await page.goto("/admin/roles");
  await expect(page.getByRole("heading", { name: "Roles & permissions" })).toBeVisible();
  await page.goto("/admin/content");
  await expect(page.getByRole("heading", { name: "Content governance" })).toBeVisible();
  await page.goto("/admin/courses/quality");
  await expect(page.getByRole("heading", { name: "Course quality monitor" })).toBeVisible();
  await page.goto("/admin/payments/operations");
  await expect(page.getByText(/Manual status overrides do not exist by design/i).first()).toBeVisible();
  await page.goto("/admin/subscriptions/operations");
  await expect(page.getByRole("heading", { name: "Subscription operations" })).toBeVisible();
  await page.goto("/admin/webhooks/operations");
  await expect(page.getByRole("heading", { name: "Webhook operations" })).toBeVisible();
  await page.goto("/admin/audit-logs");
  await expect(page.getByRole("heading", { name: "Audit logs" })).toBeVisible();
  await page.goto("/admin/security");
  await expect(page.getByRole("heading", { name: "Security monitoring" })).toBeVisible();
  await page.goto("/admin/notifications");
  await expect(page.getByRole("heading", { name: "Notification management" })).toBeVisible();
  await page.goto("/admin/settings");
  await expect(page.getByRole("heading", { name: "Platform settings" })).toBeVisible();
  await page.goto("/admin/feature-flags");
  await expect(page.getByRole("heading", { name: "Feature flags" })).toBeVisible();
  await page.goto("/admin/system/health");
  await expect(page.getByRole("heading", { name: "Operational health" })).toBeVisible();
  await page.goto("/admin/reports");
  await expect(page.getByRole("heading", { name: "Reports & exports" })).toBeVisible();
});

test("unauthenticated users cannot open phase 14 admin routes", async ({ page }) => {
  await page.goto("/admin/overview");
  await expect(page).toHaveURL(/login|access-denied/, { timeout: 10_000 });
  await page.goto("/admin/reports");
  await expect(page).toHaveURL(/login|access-denied/, { timeout: 10_000 });
});
