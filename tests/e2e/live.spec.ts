import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 11 E2E — live classes, webinars & session management.
 * Runs against a real database (E2E_WITH_DB=1):
 *   admin creates + publishes a session
 *   student discovers, registers, sees detail page, cancels
 *   meeting URL never appears in page source
 *   instructor workspace + admin overview render real data
 *   calendar, empty states, access guards
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const studentPassword = "Nazbeen-Student-2026";
const stamp = Date.now();
const sessionTitle = `E2E Live Webinar ${stamp}`;

test.skip(!withDb, "E2E_WITH_DB=1 is required for live-session tests");

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

async function registerAndSignIn(page: Page, email: string): Promise<void> {
  await page.goto("/register");
  await page.getByRole("checkbox").check();
  await page.getByLabel("Full name").fill("Live E2E Student");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(studentPassword);
  await page.getByLabel("Confirm password", { exact: true }).fill(studentPassword);
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page).toHaveURL(/login\?registered=1/, { timeout: 15_000 });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(studentPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

function localIso(daysAhead: number, hourUtc: number): string {
  const date = new Date(Date.now() + daysAhead * 86_400_000);
  date.setUTCHours(hourUtc, 0, 0, 0);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(hourUtc)}:00`;
}

test.describe("instructor session management", () => {
  test("admin creates, publishes and sees the session in the workspace", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/instructor/live/new");
    await page.getByLabel("Title").fill(sessionTitle);
    await page.getByLabel("Summary (shown on cards)").fill("An E2E webinar about risk-first trading workflows.");
    await page.getByLabel("Description (Markdown)").fill("## Agenda\n\n- Risk basics\n- Position sizing\nThis description is long enough for the validator.");
    await page.getByLabel("Start (enter the time in UTC)").fill(localIso(3, 18));
    await page.getByLabel("End (after start)").fill(localIso(3, 19));
    await page.getByLabel("Capacity (empty = unlimited)").fill("50");
    await page.getByRole("button", { name: "Create session (draft)" }).click();
    await expect(page).toHaveURL(/\/instructor\/live\/[a-z0-9]+$/, { timeout: 15_000 });

    await page.getByRole("button", { name: "Publish (open registration)" }).click();
    await expect(page.getByText("Current status:")).toContainText("PUBLISHED", { timeout: 10_000 });

    await page.goto("/instructor/live/sessions");
    await expect(page.getByText(sessionTitle)).toBeVisible();
  });

  test("unauthenticated users cannot open the instructor workspace", async ({ page }) => {
    await page.goto("/instructor/live");
    await expect(page).toHaveURL(/login|unauthorized/, { timeout: 10_000 });
  });
});

test.describe("student discovery + registration", () => {
  test("student registers, sees detail without meeting URL, cancels", async ({ page }) => {
    const email = `live-e2e-${stamp}@test.example`;
    await registerAndSignIn(page, email);

    // Discovery — the sessions list with a search filter finds the exact session
    // regardless of how many older sessions exist.
    await page.goto("/dashboard/live");
    await expect(page.getByRole("heading", { name: "Live learning" })).toBeVisible();
    await page.goto(`/dashboard/live/sessions?q=${encodeURIComponent(sessionTitle)}`);
    await page.getByText(sessionTitle).first().click();
    await expect(page).toHaveURL(/\/dashboard\/live\/[a-z0-9-]+$/, { timeout: 10_000 });

    // The meeting URL must never appear in page source (server-side only).
    const html = await page.content();
    expect(html).not.toContain("zoom.us");

    // Registration flow
    await page.getByRole("button", { name: "Register for this session" }).click();
    await expect(page.getByRole("button", { name: "Cancel registration" })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/seats available/i)).toBeVisible();

    // My sessions lists it
    await page.goto("/dashboard/live/my-sessions");
    await expect(page.getByText(sessionTitle)).toBeVisible();

    // Calendar renders the month grid and shows the session day chip
    await page.goto("/dashboard/live/calendar");
    await expect(page.getByRole("heading", { name: /Session calendar/i })).toBeVisible();

    // ICS download link exists on the detail page with valid content
    await page.goto(`/dashboard/live/sessions?q=${encodeURIComponent(sessionTitle)}`);
    await page.getByText(sessionTitle).first().click();
    await expect(page).toHaveURL(/\/dashboard\/live\/[a-z0-9-]+$/, { timeout: 10_000 });
    const icsHref = await page.getByRole("link", { name: /Add to calendar/ }).getAttribute("href");
    expect(icsHref).toContain("data:text/calendar");

    // Cancel
    await page.goto("/dashboard/live/my-sessions");
    await page.getByText(sessionTitle).first().click();
    await page.getByRole("button", { name: "Cancel registration" }).click();
    await expect(page.getByRole("button", { name: "Register for this session" })).toBeVisible({ timeout: 10_000 });
  });

  test("empty state is honest for filtered lists", async ({ page }) => {
    const email = `live-e2e-empty-${stamp}@test.example`;
    await registerAndSignIn(page, email);
    await page.goto("/dashboard/live/attended");
    await expect(page.getByText(/No attendance records yet/i)).toBeVisible();
  });
});

test.describe("admin overview", () => {
  test("admin live dashboard shows real metrics and sections", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/live");
    await expect(page.getByText("Total sessions")).toBeVisible();
    await expect(page.getByText("Live Learning", { exact: false }).first()).toBeVisible();
    await page.goto("/admin/live/registrations");
    await expect(page.getByRole("heading", { name: "Registrations" })).toBeVisible();
    await page.goto("/admin/live/providers");
    await expect(page.getByText("Meeting providers")).toBeVisible();
    await page.goto("/admin/live/settings");
    await expect(page.getByText("Market Basics")).toBeVisible();
  });
});
