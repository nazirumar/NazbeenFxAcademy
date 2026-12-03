import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 06 E2E — the five trading tools. Pages render with working forms,
 * honest empty/unavailable states, accessible labels, and preset access
 * control (login required; presets are strictly per-user). No fabricated
 * market data anywhere.
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const studentPassword = "Nazbeen-Student-2026";

test.skip(!withDb, "E2E_WITH_DB=1 is required for tools tests");

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
}

test.describe("tools index", () => {
  test("lists all five live tools with honest status", async ({ page }) => {
    await page.goto("/tools");
    await expect(page.getByRole("heading", { name: "Available now", level: 2 })).toBeVisible();
    for (const name of [
      "Position size calculator",
      "Pip & lot calculator",
      "Risk / reward calculator",
      "Forex session clock",
      "Economic calendar",
    ]) {
      await expect(page.getByRole("heading", { name, level: 3 })).toBeVisible();
    }
    // The still-unbuilt roadmap cards keep their honest coming-soon badges.
    await expect(page.getByText("Coming soon").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Position size calculator/i })).toBeVisible();
  });
});

test.describe("position size calculator", () => {
  test("computes a EURUSD position and shows assumptions", async ({ page }) => {
    await page.goto("/tools/position-size");
    await expect(page.getByRole("heading", { name: "Position size calculator", level: 1 })).toBeVisible();
    await page.getByLabel(/Account balance/i).fill("10000");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Stop-loss price").fill("1.0900");
    await page.getByRole("button", { name: /calculate position size/i }).click();
    await expect(page.getByText("Position size (lots)")).toBeVisible();
    // 1% of 10,000 = $100; 100-pip stop × $10/pip → 0.10 lots.
    const lotsRow = page.locator("dd", { hasText: /^0\.1$/ }).first();
    await expect(lotsRow).toBeVisible();
    await expect(page.getByText(/Estimate only/i).first()).toBeVisible();
    await expect(page.getByText(/spread, commission, slippage/i).first()).toBeVisible();
  });

  test("rejects a wrong-side stop with a clear error", async ({ page }) => {
    await page.goto("/tools/position-size");
    await page.getByLabel(/Account balance/i).fill("10000");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Stop-loss price").fill("1.1100");
    await page.getByRole("button", { name: /calculate position size/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /must be below/i }).first()).toBeVisible();
  });

  test("demands a conversion rate for an NGN account instead of inventing one", async ({ page }) => {
    await page.goto("/tools/position-size");
    await page.getByLabel("Account currency").selectOption("NGN");
    await page.getByLabel(/Account balance/i).fill("10000000");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Stop-loss price").fill("1.0900");
    await page.getByRole("button", { name: /calculate position size/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /USD→NGN conversion rate/i }).first()).toBeVisible();
  });
});

test.describe("pip calculator", () => {
  test("values a standard pair and a JPY pair per their conventions", async ({ page }) => {
    await page.goto("/tools/pip-calculator");
    await expect(page.getByRole("heading", { name: /Pip & lot calculator/i, level: 1 })).toBeVisible();
    await page.getByLabel("Lot size").fill("1");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByRole("button", { name: /calculate pip values/i }).click();
    await expect(page.getByText("Pip size", { exact: true })).toBeVisible();
    // Pip value per standard lot: 100000 × 0.0001 = 10 USD.
    await expect(page.locator("dd", { hasText: /^10$/ }).first()).toBeVisible();

    // JPY pair without a conversion rate → honest error, no invented rate.
    await page.getByLabel("Instrument").selectOption("USDJPY");
    await page.getByRole("button", { name: /calculate pip values/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /JPY→USD/i }).first()).toBeVisible();
  });

  test("gold uses metal specifications (100 oz contract)", async ({ page }) => {
    await page.goto("/tools/pip-calculator");
    await page.getByLabel("Instrument").selectOption("XAUUSD");
    await page.getByLabel("Lot size").fill("1");
    await page.getByLabel("Entry price").fill("2400");
    await page.getByRole("button", { name: /calculate pip values/i }).click();
    await expect(page.getByText("Contract size (1 lot)")).toBeVisible();
    await expect(page.getByText("100", { exact: true }).first()).toBeVisible();
  });
});

test.describe("risk/reward calculator", () => {
  test("computes a 1:2 BUY with the break-even win-rate label", async ({ page }) => {
    await page.goto("/tools/risk-reward");
    await expect(page.getByRole("heading", { name: /Risk \/ reward calculator/i, level: 1 })).toBeVisible();
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Stop-loss price").fill("1.0900");
    await page.getByLabel("Take-profit price").fill("1.1200");
    await page.getByLabel(/Account balance/i).fill("10000");
    await page.getByLabel("Lot size (optional)").fill("1");
    await page.getByRole("button", { name: /calculate risk \/ reward/i }).click();
    await expect(page.getByText("Risk / reward ratio")).toBeVisible();
    await expect(page.locator("dd", { hasText: /^1 : 2$/ }).first()).toBeVisible();
    await expect(page.getByText(/Break-even win rate/i).first()).toBeVisible();
    await expect(page.getByText(/before costs|BEFORE trading costs/i).first()).toBeVisible();
    await expect(page.getByText(/does not guarantee profitability/i).first()).toBeVisible();
  });

  test("rejects a BUY take-profit below entry", async ({ page }) => {
    await page.goto("/tools/risk-reward");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Stop-loss price").fill("1.0900");
    await page.getByLabel("Take-profit price").fill("1.0800");
    await page.getByLabel(/Account balance/i).fill("10000");
    await page.getByLabel("Lot size (optional)").fill("1");
    await page.getByRole("button", { name: /calculate risk \/ reward/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /must be above/i }).first()).toBeVisible();
  });
});

test.describe("forex session clock", () => {
  test("renders all four sessions with status and disclaimers", async ({ page }) => {
    await page.goto("/tools/forex-sessions");
    await expect(page.getByRole("heading", { name: "Forex session clock", level: 1 })).toBeVisible();
    for (const id of ["sydney", "tokyo", "london", "new-york"]) {
      await expect(page.getByTestId(`session-${id}`)).toBeVisible();
    }
    await expect(page.getByText(/public holidays/i)).toBeVisible();
    await expect(page.getByText(/not a feed of live market status/i)).toBeVisible();
    await expect(page.getByText(/IANA timezone|IANA timezone|daylight-saving/i).first()).toBeVisible();
  });
});

test.describe("economic calendar", () => {
  test("shows the truthful not-configured state without credentials", async ({ page }) => {
    test.skip(Boolean(process.env.FINNHUB_API_KEY), "Runs only without a configured provider key");
    await page.goto("/tools/economic-calendar");
    await expect(page.getByRole("heading", { name: "Forex session clock", level: 1 })).toBeHidden();
    await expect(page.getByText(/not been connected/i)).toBeVisible();
    await expect(page.getByText(/no provider credentials/i)).toBeVisible();
    // No invented events — the table must not exist in this state.
    await expect(page.getByRole("table")).toHaveCount(0);
  });
});

test.describe("saved presets", () => {
  test("preset saving requires authentication", async ({ page }) => {
    await page.goto("/tools/position-size");
    await expect(page.getByText(/sign in to save your own calculator presets/i)).toBeVisible();
    await expect(page.getByLabel(/save current inputs as preset/i)).toHaveCount(0);
  });

  test("a signed-in user can save, load and delete a preset", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/tools/position-size");
    await page.getByLabel(/Account balance/i).fill("5000");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Stop-loss price").fill("1.0950");
    await page.getByRole("button", { name: /calculate position size/i }).click();
    await page.getByLabel(/save current inputs as preset/i).fill("e2e-preset-a");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "e2e-preset-a", exact: true })).toBeVisible({ timeout: 10_000 });

    // Reset the form, then load the preset back.
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByLabel(/Account balance/i)).toHaveValue("");
    await page.getByRole("button", { name: "e2e-preset-a", exact: true }).click();
    await expect(page.getByLabel(/Account balance/i)).toHaveValue("5000");

    await page.getByRole("button", { name: /delete preset e2e-preset-a/i }).click();
    await expect(page.getByRole("button", { name: "e2e-preset-a", exact: true })).toHaveCount(0);
  });

  test("presets are strictly per-user (cross-user access denied)", async ({ browser, page }) => {
    // The second user registers FIRST in its own context (registration may
    // refuse an already-signed-in session). Admin then saves a preset in the
    // default context; the student must see nothing of the admin's.
    const secondContext = await browser.newContext();
    const secondPage = await secondContext.newPage();
    const unique = `tools-iso-${Date.now()}`;
    await secondPage.goto("/register");
    // Terms checkbox first, mirroring the auth-flows convention (blur-driven
    // validation under React 19 resets a later click).
    await secondPage.getByRole("checkbox").check();
    await secondPage.getByLabel("Full name").fill("Isolation E2E");
    await secondPage.getByLabel("Email").fill(`${unique}@nazbeen.test`);
    await secondPage.getByLabel("Password", { exact: true }).fill(studentPassword);
    await secondPage.getByLabel("Confirm password", { exact: true }).fill(studentPassword);
    await secondPage.getByRole("button", { name: /create account/i }).click();
    // Registration routes through /login?registered=1 (verify-your-email
    // flow) — sign the fresh user in to establish their session.
    await expect(secondPage).toHaveURL(/login\?registered=1/, { timeout: 15_000 });
    await secondPage.getByLabel("Email").fill(`${unique}@nazbeen.test`);
    await secondPage.getByLabel("Password", { exact: true }).fill(studentPassword);
    await secondPage.getByRole("button", { name: "Sign in" }).click();
    await expect(secondPage).toHaveURL(/dashboard/, { timeout: 15_000 });

    await login(page, adminEmail, adminPassword);
    await page.goto("/tools/position-size");
    await page.getByLabel(/Account balance/i).fill("7000");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Stop-loss price").fill("1.0950");
    await page.getByRole("button", { name: /calculate position size/i }).click();
    await page.getByLabel(/save current inputs as preset/i).fill("e2e-iso-preset");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "e2e-iso-preset", exact: true })).toBeVisible({ timeout: 10_000 });

    const mine = await secondPage.request.get("/api/tools/presets?calculatorType=POSITION_SIZE");
    const mineBody = (await mine.json()) as { ok: boolean; data?: { presets: { id: string }[] } };
    expect(mine.ok()).toBe(true);
    expect(mineBody.data?.presets).toEqual([]);

    // The admin's preset ids are invisible to the other user: no oracle, 404.
    const adminList = await page.request.get("/api/tools/presets?calculatorType=POSITION_SIZE");
    const adminBody = (await adminList.json()) as { data?: { presets: { id: string }[] } };
    const adminIds = adminBody.data?.presets.map((preset) => preset.id) ?? [];
    expect(adminIds.length).toBeGreaterThan(0);
    for (const id of adminIds) {
      const direct = await secondPage.request.get(`/api/tools/presets/${id}`);
      expect(direct.status()).toBe(404);
    }
    await secondContext.close();
  });

  test("unauthenticated preset API access is rejected", async ({ request }) => {
    const response = await request.get("/api/tools/presets");
    expect(response.status()).toBe(401);
    const created = await request.post("/api/tools/presets", {
      data: { name: "x", calculatorType: "POSITION_SIZE", settings: {} },
    });
    expect(created.status()).toBe(401);
  });
});
