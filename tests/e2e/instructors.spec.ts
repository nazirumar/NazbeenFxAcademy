import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 13 E2E — instructor & mentor management (E2E_WITH_DB=1):
 * - student teaching application page renders with the full form
 * - student instructor directory + mentorship catalog render honest empty states
 * - student mentorship applications/sessions render
 * - admin instructor consoles render
 * - unauthenticated access redirects
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const studentPassword = "Nazbeen-Student-2026";
const stamp = Date.now();

test.skip(!withDb, "E2E_WITH_DB=1 is required for phase 13 tests");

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
  await page.getByLabel("Full name").fill("Phase13 E2E Student");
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

test.describe("student phase 13 surfaces", () => {
  test("teaching application page renders the full form", async ({ page }) => {
    const email = `ph13-apply-${stamp}@test.example`;
    await registerAndSignIn(page, email);
    await page.goto("/dashboard/teaching/apply");
    await expect(page.getByRole("heading", { name: "Teach at Nazbeen Academy" })).toBeVisible();
    await expect(page.getByLabel("Full name")).toBeVisible();
    await expect(page.getByLabel("Professional biography (min 50 chars)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit application" })).toBeVisible();
  });

  test("instructor directory and mentorship catalog render honestly", async ({ page }) => {
    const email = `ph13-browse-${stamp}@test.example`;
    await registerAndSignIn(page, email);
    await page.goto("/dashboard/instructors");
    await expect(page.getByText("Meet the team").first()).toBeVisible();
    await page.goto("/dashboard/mentorship");
    const body = await page.content();
    expect(body).toMatch(/No programs open right now|Mentorship programs/);
    await page.goto("/dashboard/mentorship/applications");
    await expect(page.getByText("No applications yet")).toBeVisible();
    await page.goto("/dashboard/mentorship/sessions");
    await expect(page.getByText("No sessions yet")).toBeVisible();
    await page.goto("/dashboard/mentorship/my-programs");
    await expect(page.getByText(/Not enrolled in a program yet|My mentorship programs/).first()).toBeVisible();
  });
});

test.describe("admin phase 13 consoles", () => {
  test("instructor and mentorship consoles render", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/instructors");
    await expect(page.getByText("Instructors", { exact: true }).first()).toBeVisible();
    await page.goto("/admin/instructors/applications");
    await expect(page.getByText("Instructor applications")).toBeVisible();
    await page.goto("/admin/instructors/assignments");
    await expect(page.getByText("Course assignments")).toBeVisible();
    await page.goto("/admin/mentorship");
    await expect(page.getByText("Mentorship management")).toBeVisible();
    await page.goto("/admin/mentorship/programs");
    await expect(page.getByText("Mentorship programs").first()).toBeVisible();
    await page.goto("/admin/mentorship/agreements");
    await expect(page.getByText("Compensation agreements")).toBeVisible();
  });
});

test.describe("security", () => {
  test("unauthenticated users cannot open phase 13 routes", async ({ page }) => {
    await page.goto("/dashboard/teaching/apply");
    await expect(page).toHaveURL(/login/, { timeout: 10_000 });
    await page.goto("/dashboard/mentorship");
    await expect(page).toHaveURL(/login/, { timeout: 10_000 });
  });
});
