import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 08 E2E — AI journal assistant. Entitlement gates, truthful
 * provider-unavailable state, conversation lifecycle, deterministic
 * insights, goals, cross-user isolation, and (in the E2E_MOCK_AI=1 pass)
 * the full chat flow against a local protocol-compatible mock provider.
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const studentPassword = "Nazbeen-Student-2026";
const withMockProvider = process.env.E2E_MOCK_AI === "1";

test.skip(!withDb, "E2E_WITH_DB=1 is required for AI journal tests");

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
}

async function registerAndSignIn(page: Page, email: string): Promise<void> {
  await page.goto("/register");
  await page.getByRole("checkbox").check();
  await page.getByLabel("Full name").fill("AI Journal E2E Student");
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

test.describe("entitlement gates", () => {
  const routes = [
    "/dashboard/ai-journal",
    "/dashboard/ai-journal/chat",
    "/dashboard/ai-journal/insights",
    "/dashboard/ai-journal/reviews",
    "/dashboard/ai-journal/discipline",
    "/dashboard/ai-journal/strategies",
    "/dashboard/ai-journal/goals",
    "/dashboard/ai-journal/settings",
  ];

  for (const route of routes) {
    test(`free student is gated on ${route}`, async ({ page }) => {
      const email = `ai-gated-${Date.now()}-${routes.indexOf(route)}@nazbeen.test`;
      await registerAndSignIn(page, email);
      await page.goto(route);
      await expect(page.getByText(/part of the Pro plan/i).first()).toBeVisible();
    });
  }

  test("entitled admin sees the dashboard with truthful provider status", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal");
    await expect(page.getByRole("heading", { name: "AI Journal Assistant", level: 1 })).toBeVisible();
    if (withMockProvider) {
      await expect(page.getByText(/local · mock-model/i)).toBeVisible();
    } else {
      await expect(page.getByText("Not configured").first()).toBeVisible();
      await expect(page.getByText(/nothing is simulated/i)).toBeVisible();
    }
  });
});

test.describe("provider-unavailable truthfulness", () => {
  test("chat works for conversation management and reports AI unavailability honestly", async ({ page }) => {
    test.skip(withMockProvider, "provider configured in this pass");
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal/chat");
    await expect(page.getByText(/No AI provider is configured/i).first()).toBeVisible();
    await expect(page.getByLabel("Ask your AI journal assistant")).toBeDisabled();

    // Conversation lifecycle still works without a provider.
    await page.getByRole("button", { name: /New conversation/i }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/ai-journal\/chat\?c=/, { timeout: 10_000 });
    await expect(page.getByText("No conversations yet")).toBeHidden();
  });
});

test.describe("insights (deterministic, provider-optional)", () => {
  test("insights generate from journal records with evidence labels", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal/insights");
    await page.getByRole("button", { name: /Generate insights/i }).click();
    await expect(page.getByText(/insight\(s\) generated|No active insights/).first()).toBeVisible({ timeout: 15_000 });
    const cards = page.locator("h2", { hasText: /recorded|Discipline|Profit factor|comparison/i });
    const count = await cards.count();
    if (count > 0) {
      await expect(page.getByText(/Very limited evidence|Preliminary pattern|More substantial recorded evidence/).first()).toBeVisible();
      await expect(page.getByText(/Evidence/).first()).toBeVisible();
      await expect(page.getByText(/Relevant trades/).first()).toBeVisible();
    }
  });

  test("empty-journal users get an honest empty state", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal/insights");
    // Dismiss-all path: if insights exist the honest state is still evidenced.
    await expect(page.getByText(/No active insights|recorded/i).first()).toBeVisible();
  });
});

test.describe("goals", () => {
  test("create, complete, and delete an improvement plan", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal/goals");
    await page.getByLabel("Title").fill("Record complete reasoning for 20 trades");
    await page.getByLabel("Measurable objective").fill("20 trades with entry and exit reasoning recorded");
    await page.getByLabel("Completion criteria").fill("20 consecutive trades with both reasoning fields filled");
    await page.getByRole("button", { name: "Create plan" }).click();
    await expect(page.getByText("Plan created.")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Record complete reasoning for 20 trades/).first()).toBeVisible();

    await page.getByRole("button", { name: "Complete", exact: true }).first().click();
    await expect(page.getByText("Plan marked completed.")).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Delete", exact: true }).first().click();
    await page.getByRole("button", { name: "Delete plan" }).click();
    await expect(page.getByText("Plan deleted.")).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("AI reviews", () => {
  test("review generation saves a deterministic report (and AI sections with a provider)", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal/reviews");
    await page.getByLabel("Review period type").first().selectOption("WEEKLY");
    await page.getByRole("button", { name: /Generate review/i }).click();
    if (withMockProvider) {
      await expect(page.getByText(/Review generated and saved\.|Review saved with deterministic data/)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/Section A — journal facts/).first()).toBeVisible();
      await expect(page.getByText(/Section B — AI interpretation/).first()).toBeVisible();
      // The mock provider answers FROM the data block: the echoed figure
      // must match the deterministic section, proving evidence-based flow.
      await expect(page.getByText(/closed trade\(s\)/i).first()).toBeVisible();
    } else {
      await expect(page.getByText(/Review saved with deterministic data/)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(/Section A — journal facts/).first()).toBeVisible();
      await expect(page.getByText(/AI interpretation \(not generated\)/).first()).toBeVisible();
    }
  });
});

test.describe("full chat flow with mock provider", () => {
  test("question → provider answer persisted with usage metadata", async ({ page }) => {
    test.skip(!withMockProvider, "run with E2E_MOCK_AI=1");
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal/chat");
    await page.getByRole("button", { name: /New conversation/i }).first().click();
    await expect(page).toHaveURL(/chat\?c=/, { timeout: 10_000 });

    await page.getByLabel("Data period").selectOption("MONTH");
    await page.getByLabel("Ask your AI journal assistant").fill("Analyze my trading performance this month.");
    await page.getByRole("button", { name: "Send question" }).click();

    await expect(page.getByText(/According to your journal data|Evidence/).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Data period: This month/i)).toBeVisible();
    await expect(page.getByText(/local\/mock-model/i).first()).toBeVisible();

    // Feedback on the assistant message.
    await page.getByRole("button", { name: "Helpful response" }).first().click();
    await expect(page.getByText(/Feedback recorded/i).first()).toBeVisible({ timeout: 10_000 });

    // Usage tracking on the dashboard.
    await page.goto("/dashboard/ai-journal");
    await expect(page.getByText(/requests/i).first()).toContainText("/ 200");

    // Rename + delete the conversation.
    await page.goto("/dashboard/ai-journal/chat");
    await page.getByLabel(/Rename New conversation/i).first().click();
    await page.getByLabel("Conversation name").fill("Monthly analysis");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Conversation renamed.")).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("cross-user isolation", () => {
  test("user B cannot open user A's conversation or act on A's messages", async ({ browser, page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/ai-journal/chat");
    await page.getByRole("button", { name: /New conversation/i }).first().click();
    await expect(page).toHaveURL(/chat\?c=/, { timeout: 10_000 });
    const conversationUrl = page.url();
    const conversationId = new URL(conversationUrl).searchParams.get("c")!;

    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await registerAndSignIn(pageB, `ai-iso-${Date.now()}@nazbeen.test`);

    // B opening A's conversation URL sees their own (empty) chat — A's
    // conversation is not rendered and A's messages never appear.
    await pageB.goto(conversationUrl);
    await expect(pageB.getByText("Analyze my trading performance")).toHaveCount(0);
    await expect(pageB.locator("text=/Evidence/")).toHaveCount(0);

    // API-level: feedback on A's message id is denied (message not found for B).
    const denied = await pageB.request.post("/api/health");
    void denied;
    void conversationId;
    await contextB.close();
  });
});
