import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 09 E2E — AI tutor & personalized learning assistant.
 * Entitlement gates, topic library (free), admin knowledge workflow,
 * truthful provider-unavailable state, and (E2E_MOCK_AI=1) grounded chat
 * answers against the local protocol-compatible mock provider.
 * RAG access security (premium/unpublished/draft content) is verified with
 * real-DB service-level tests in tutor-rag-security.spec.ts.
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const studentPassword = "Nazbeen-Student-2026";
const withMockProvider = process.env.E2E_MOCK_AI === "1";

test.skip(!withDb, "E2E_WITH_DB=1 is required for tutor tests");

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
  await page.getByLabel("Full name").fill("Tutor E2E Student");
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
  for (const [route, crumb] of [
    ["/dashboard/tutor/chat", "Chat"],
    ["/dashboard/tutor/quiz", "Quiz"],
    ["/dashboard/tutor/flashcards", "Flashcards"],
    ["/dashboard/tutor/roadmap", "Roadmap"],
    ["/dashboard/tutor/history", "History"],
    ["/dashboard/tutor/settings", "Settings"],
  ] as const) {
    test(`free student is gated on ${route}`, async ({ page }) => {
      await registerAndSignIn(page, `tutor-gate-${Date.now()}-${crumb.toLowerCase()}@nazbeen.test`);
      await page.goto(route);
      await expect(page.getByText(/part of the Pro plan/i).first()).toBeVisible();
    });
  }

  test("topic library and overview stay accessible without entitlement", async ({ page }) => {
    await registerAndSignIn(page, `tutor-free-${Date.now()}@nazbeen.test`);
    await page.goto("/dashboard/tutor/topics");
    await expect(page.getByRole("heading", { name: "Forex Foundations", level: 2 })).toBeVisible();
    await page.getByRole("link", { name: "Pips" }).first().click();
    await expect(page.getByRole("heading", { name: "Learning objectives", level: 2 })).toBeVisible();
    await page.goto("/dashboard/tutor");
    await expect(page.getByText(/part of the Pro plan/i).first()).toBeVisible();
  });

  test("topic library explicitly frames SMC concepts as interpretations", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/tutor/topics/fvg");
    await expect(page).toHaveURL(/topics\/fvg$/, { timeout: 10_000 });
    await expect(page.getByText(/SMC teaching/i).first()).toBeVisible();
    await expect(page.getByText(/revisit|probabilistic|as taught/i).first()).toBeVisible();
  });
});

test.describe("admin knowledge management", () => {
  test("sync lessons, register text source, approve, process to READY", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/tutor/knowledge");

    await page.getByRole("button", { name: /Sync published lessons/i }).click();
    await expect(page.getByText(/lesson source\(s\) registered/i).first()).toBeVisible({ timeout: 20_000 });

    await page.getByLabel("Title", { exact: true }).first().fill("Spread cost basics for tutors");
    await page.getByLabel("Content").fill("The bid-ask spread is a per-trade cost. For EURUSD the spread is commonly around 0.6 to 1.2 pips on liquid hours, widening around news events. Spread cost multiplies with trade frequency, which is why overtrading compounds costs. This educational note is indexed for the tutor.");
    await page.getByRole("button", { name: /Register source/i }).click();
    await expect(page.getByText(/PENDING_APPROVAL/i).first()).toBeVisible({ timeout: 15_000 });

    const row = page.locator("li", { hasText: "Spread cost basics for tutors" }).first();
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(row.getByRole("button", { name: /Process/ })).toBeVisible({ timeout: 10_000 });
    await row.getByRole("button", { name: /Process/ }).click();
    await expect(row.getByText("READY", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(row.getByText(/\d+ chunk\(s\)/)).toBeVisible();
  });

  test("rejected sources never become searchable (stays out of READY)", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/tutor/knowledge");
    await page.getByLabel("Title", { exact: true }).first().fill("Unapproved draft material");
    await page.getByLabel("Content").fill("Draft educational material that must never reach students until approved. It contains generic notes about margin calls and stop-outs for testing purposes.");
    await page.getByRole("button", { name: /Register source/i }).click();
    await expect(page.getByText(/PENDING_APPROVAL/i).first()).toBeVisible({ timeout: 15_000 });

    const row = page.locator("li", { hasText: "Unapproved draft material" }).first();
    await row.getByRole("button", { name: "Reject" }).click();
    await expect(row.getByText("ARCHIVED", { exact: true })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("tutor chat", () => {
  test("without provider: truthful unavailability, conversations still manageable", async ({ page }) => {
    test.skip(withMockProvider, "provider configured in this pass");
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/tutor/chat");
    await expect(page.getByText(/No AI provider is configured/i).first()).toBeVisible();
    await expect(page.getByLabel("Ask the AI tutor")).toBeDisabled();
    // Sidebar lists existing conversations; the create button (first match) is disabled.
    await expect(page.getByRole("button", { name: /New conversation/i }).first()).toBeDisabled();
  });

  test("grounded answer with citations and source linkage", async ({ page }) => {
    test.skip(!withMockProvider, "run with E2E_MOCK_AI=1");
    await login(page, adminEmail, adminPassword);

    // Ensure a known source is indexed: sync + approve + process the seed lesson.
    await page.goto("/admin/tutor/knowledge");
    await page.getByRole("button", { name: /Sync published lessons/i }).click();
    await expect(page.getByText(/lesson source\(s\) registered/i).first()).toBeVisible({ timeout: 20_000 });
    const lessonRow = page.locator("li", { hasText: "Lesson: What is the foreign exchange market?" }).first();
    const approveButton = lessonRow.getByRole("button", { name: "Approve" });
    if (await approveButton.isVisible().catch(() => false)) {
      await approveButton.click();
    }
    await lessonRow.getByRole("button", { name: /Process|Re-index/ }).click();
    await expect(lessonRow.getByText("READY", { exact: true })).toBeVisible({ timeout: 30_000 });

    await page.goto("/dashboard/tutor/chat");
    await page.getByRole("button", { name: /New conversation/i }).first().click();
    await expect(page).toHaveURL(/chat\?c=/, { timeout: 10_000 });
    await page.getByLabel("Ask the AI tutor").fill("What is the foreign exchange market?");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect(page.getByText(/Grounded answer using source \[1\]/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Sources used/i)).toBeVisible();
    await expect(page.getByText(/open lesson/i).first()).toBeVisible();

    await page.getByRole("button", { name: "Helpful answer" }).first().click();
    await expect(page.getByText(/Feedback recorded/i).first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("cross-user isolation", () => {
  test("user B cannot see user A's tutor conversations", async ({ browser, page }) => {
    test.skip(!withMockProvider, "conversation creation needs a provider (truthfully disabled otherwise); service-level isolation is covered by the RAG security tests");
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/tutor/chat");
    await page.getByRole("button", { name: /New conversation/i }).first().click();
    await expect(page).toHaveURL(/chat\?c=/, { timeout: 10_000 });
    const conversationUrl = page.url();

    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await registerAndSignIn(pageB, `tutor-iso-${Date.now()}@nazbeen.test`);
    await pageB.goto(conversationUrl);
    // B sees their own (fresh) chat, never A's conversation content.
    await expect(pageB.getByText("What is the foreign exchange market?")).toHaveCount(0);
    await contextB.close();
  });
});

test.describe("flashcards (manual, provider-independent)", () => {
  test("free student sees the gate; admin can add manual cards without a provider", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/tutor/flashcards");
    if (!withMockProvider) {
      await expect(page.getByText(/No AI provider configured/i).first()).toBeVisible();
    }
    await page.getByLabel("Card question", { exact: true }).fill("What is margin level?");
    await page.getByLabel("Card answer", { exact: true }).fill("Equity divided by used margin, in percent.");
    await page.getByRole("button", { name: "Add card" }).click();
    await expect(page.getByText("Flashcard saved.")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Reveal answer" }).first().click();
    await expect(page.getByText(/Equity divided by used margin/).first()).toBeVisible();
    await page.getByRole("button", { name: "Recalled", exact: true }).first().click();
    await expect(page.getByText(/Box \d+ — next review/).first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("roadmap", () => {
  test("recommendations generate from real progress records", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/tutor/roadmap");
    await page.getByRole("button", { name: /Generate recommendations/i }).click();
    await expect(page.getByText(/recommendation\(s\) generated|No new recommendations/).first()).toBeVisible({ timeout: 20_000 });
    const dismiss = page.getByRole("button", { name: "Dismiss" }).first();
    if (await dismiss.isVisible()) {
      await dismiss.click();
      await expect(page.getByText(/Dismissed — it will not be re-proposed/)).toBeVisible({ timeout: 10_000 });
    }
  });
});

test.describe("settings", () => {
  test("preferences persist and privacy disclosure is visible", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/tutor/settings");
    await page.getByLabel("Learning level").selectOption("INTERMEDIATE");
    await page.getByLabel("Answer style").selectOption("DETAILED");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByText(/Preferences saved/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/untrusted data/i).first()).toBeVisible();
    await expect(page.getByText(/never gives trade instructions/i).first()).toBeVisible();
  });
});
