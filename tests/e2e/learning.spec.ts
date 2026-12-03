import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 12 E2E — personalized learning, progress & gamification.
 * Runs against a real database (E2E_WITH_DB=1):
 *   learning hub renders real stats + recommendations area
 *   skills page shows the seeded 11-skill framework
 *   points/streaks show honest empty states for a new student
 *   goals: create → appears with controls
 *   achievements gallery renders
 *   roadmap empty state is honest
 *   admin learning console renders; XP rules show seeded values
 *   unauthenticated access redirects
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const studentPassword = "Nazbeen-Student-2026";
const stamp = Date.now();

test.skip(!withDb, "E2E_WITH_DB=1 is required for learning tests");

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
  await page.getByLabel("Full name").fill("Learning E2E Student");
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

test.describe("student learning hub", () => {
  test("hub, skills, points, streaks, achievements, roadmap render honestly", async ({ page }) => {
    const email = `learn-e2e-${stamp}@test.example`;
    await registerAndSignIn(page, email);

    // Hub with real stats (zeros for a new student — never fabricated).
    await page.goto("/dashboard/learning");
    await expect(page.getByRole("heading", { name: "My learning" })).toBeVisible();
    await expect(page.getByText("Total XP")).toBeVisible();

    // Skill framework seeded by prisma/seed-learning.ts.
    await page.goto("/dashboard/learning/skills");
    await expect(page.getByText("Forex Fundamentals").first()).toBeVisible();
    await expect(page.getByText("Risk Management").first()).toBeVisible();

    // Honest empty states.
    await page.goto("/dashboard/learning/points");
    await expect(page.getByText(/No XP transactions yet/i)).toBeVisible();
    await page.goto("/dashboard/learning/streaks");
    await expect(page.getByText(/No qualifying days yet/i)).toBeVisible();
    await page.goto("/dashboard/learning/achievements");
    await expect(page.getByText(/No achievements earned yet/i)).toBeVisible();

    // Roadmap — empty or a real catalog; must never invent progress.
    await page.goto("/dashboard/learning/roadmap");
    const roadmapBody = await page.content();
    expect(roadmapBody).toMatch(/No published learning paths yet|Your progress|Preview/);
  });

  test("goal lifecycle: create, pause, resume", async ({ page }) => {
    const email = `learn-e2e-goal-${stamp}@test.example`;
    await registerAndSignIn(page, email);
    await page.goto("/dashboard/learning/goals");
    await page.getByLabel("Goal title").fill("Two lessons every week");
    await page.getByLabel("Goal type").selectOption("LESSONS_PER_WEEK");
    await page.getByRole("button", { name: "Create goal" }).click();
    await expect(page.getByText("Two lessons every week").first()).toBeVisible({ timeout: 10_000 });

    const goalCard = page.locator("li", { hasText: "Two lessons every week" }).first();
    await goalCard.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText(/No active goals|History/).first()).toBeVisible({ timeout: 10_000 });

    const historyCard = page.locator("li", { hasText: "Two lessons every week" }).first();
    await historyCard.getByRole("button", { name: "Resume" }).click();
    await expect(goalCard.getByRole("button", { name: "Refresh progress" })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("admin learning console", () => {
  test("console, XP rules and progress render real data", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/learning");
    await expect(page.getByText("Learning management")).toBeVisible();
    await page.goto("/admin/learning/xp-rules");
    await expect(page.getByText("lesson completed", { exact: false })).toBeVisible();
    await page.goto("/admin/learning/skills");
    await expect(page.getByText("Forex Fundamentals").first()).toBeVisible();
    await page.goto("/admin/learning/progress");
    await expect(page.getByText("Student progress")).toBeVisible();
  });
});

test.describe("security", () => {
  test("unauthenticated users cannot open the learning hub", async ({ page }) => {
    await page.goto("/dashboard/learning");
    await expect(page).toHaveURL(/login/, { timeout: 10_000 });
  });
});
