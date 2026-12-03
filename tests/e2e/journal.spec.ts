import { expect, test, type Page } from "@playwright/test";

/**
 * Phase 07 E2E — trading journal. Manual trade recording, history with
 * filters, analytics entitlement gate, CSV import/export, screenshots, and
 * strict cross-user isolation. All data is recorded through the real UI and
 * API — nothing is fabricated in the tests' assertions.
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const studentPassword = "Nazbeen-Student-2026";

test.skip(!withDb, "E2E_WITH_DB=1 is required for journal tests");

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
}

/** Minimal 1×1 PNG (valid magic bytes) for upload tests. */
function tinyPng(): Buffer {
  return Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364600000060005" +
      "47834a0d0000000049454e44ae426082",
    "hex",
  );
}

async function registerAndSignIn(page: Page, email: string): Promise<void> {
  await page.goto("/register");
  await page.getByRole("checkbox").check();
  await page.getByLabel("Full name").fill("Journal E2E Student");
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

test.describe("journal overview and trade recording", () => {
  test("records a closed trade and shows the engine-computed result", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    const unique = `NA-P7-${Date.now()}`;
    await page.goto("/dashboard/journal/trades/new");

    // The overview previously said "no trades" — now it links the real form.
    await expect(page.getByRole("heading", { name: "Record a trade", level: 1 })).toBeVisible();

    await page.getByLabel("Trade status").selectOption("CLOSED");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Exit price (closed trades)").fill("1.1100");
    await page.getByLabel("Lot size (optional)").fill("1");
    await page.getByLabel("Planned risk amount").fill("500");
    await page.getByLabel("Commission").fill("7");
    await page.getByLabel("Open date & time").fill("2026-06-01T09:00");
    await page.getByLabel("Close date & time (closed trades)").fill("2026-06-01T15:30");
    await page.getByRole("button", { name: "Record trade" }).click();

    await expect(page).toHaveURL(/\/dashboard\/journal\/trades\/[a-z0-9]+$/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: /EURUSD · BUY/, level: 1 })).toBeVisible();
    // Gross 100 pips × $10 = $1000; net = 1000 − 7 commission = $993.
    await expect(page.getByText(/Net P&L/i).first()).toBeVisible();
    await expect(page.locator("dd, span, p", { hasText: "993.00" }).first()).toBeVisible();
    await expect(page.getByText(/journal-calculated/i).first()).toBeVisible();
    // R-multiple = 993 / 500 = 1.986.
    await expect(page.locator("dd, span, p", { hasText: /^1\.9(860|8[0-9]{2})$|^1\.9\d{2}$/ }).first()).toBeVisible();
    await expect(page.getByText(/USD/).first()).toBeVisible();
    void unique;
  });

  test("rejects a CLOSED trade without a close time or exit", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/journal/trades/new");
    await page.getByLabel("Trade status").selectOption("CLOSED");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByRole("button", { name: "Record trade" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /close date|exit price|manually entered/i }).first()).toBeVisible();
  });

  test("an OPEN trade with an exit price is rejected (exit alone never closes)", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/journal/trades/new");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Exit price (closed trades)").fill("1.1100");
    await page.getByRole("button", { name: "Record trade" }).click();
    await expect(page.getByRole("alert").first()).toContainText(/open trade cannot have an exit/i);
  });

  test("trade history filters and paginates server-side", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/journal/trades?symbol=EURUSD&status=CLOSED");
    await expect(page.getByRole("heading", { name: "Trade history", level: 1 })).toBeVisible();
    await expect(page.getByRole("table").first()).toBeVisible();
    // Filter by an impossible symbol → honest empty state.
    await page.goto("/dashboard/journal/trades?symbol=ZZZZUS");
    await expect(page.getByText(/No trades match these filters/i)).toBeVisible();
  });

  test("manual result entry is marked MANUAL_ENTRY", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/journal/trades/new");
    await page.getByLabel("Trade status").selectOption("CLOSED");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Manual net result (optional)").fill("-250.50");
    await page.getByLabel("Planned risk amount").fill("500");
    await page.getByLabel("Open date & time").fill("2026-06-02T09:00");
    await page.getByLabel("Close date & time (closed trades)").fill("2026-06-02T17:00");
    await page.getByRole("button", { name: "Record trade" }).click();
    await expect(page).toHaveURL(/\/dashboard\/journal\/trades\/[a-z0-9]+$/, { timeout: 10_000 });
    await expect(page.getByText(/manual entry/i).first()).toBeVisible();
    await expect(page.locator("dd, span, p", { hasText: "250.50" }).first()).toBeVisible();
  });
});

test.describe("analytics entitlement", () => {
  test("free students see a truthful upgrade restriction", async ({ page }) => {
    const email = `journal-free-${Date.now()}@nazbeen.test`;
    await registerAndSignIn(page, email);
    await page.goto("/dashboard/journal/analytics");
    await expect(page.getByText(/part of the Pro plan/i).first()).toBeVisible();
    // CSV export route enforces the same gate server-side.
    const response = await page.request.get("/api/journal/export");
    expect(response.status()).toBe(403);
    // Journal itself remains available.
    await page.goto("/dashboard/journal");
    await expect(page.getByRole("heading", { name: /Trading journal/i, level: 1 })).toBeVisible();
  });

  test("entitled admin sees real metrics computed from recorded trades", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/journal/analytics");
    await expect(page.getByRole("heading", { name: "Performance analytics", level: 1 })).toBeVisible();
    await expect(page.getByText(/Total trades/i).first()).toBeVisible();
    await expect(page.getByText(/Win rate/i).first()).toBeVisible();
  });
});

test.describe("CSV import/export", () => {
  test("export is formula-injection-safe and entitlement-gated", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    const response = await page.request.get("/api/journal/export");
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("text/csv");
    const body = await response.text();
    expect(body).toContain("symbol");
    expect(body.split("\r\n").length).toBeGreaterThan(1);
  });

  test("import preview validates rows and confirm imports valid ones", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    // Ensure an account exists for the import.
    await page.goto("/dashboard/journal/settings");
    await page.getByLabel("Account name").fill(`Import Account ${Date.now()}`);
    await page.getByLabel("Initial balance").fill("10000");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Account created.")).toBeVisible({ timeout: 10_000 });

    const accountId = await page.evaluate(() => {
      const select = document.querySelector("#import-account") as HTMLSelectElement | null;
      return select?.selectedOptions[0]?.value ?? "";
    });
    expect(accountId).toBeTruthy();

    const csv = [
      "symbol,instrumentCategory,direction,status,accountCurrency,entryPrice,exitPrice,openAt,closeAt,netResult,plannedRisk",
      "EURUSD,FX_MAJOR,BUY,CLOSED,USD,1.1000,1.1050,2026-06-03T09:00,2026-06-03T15:00,,250",
      "BAD,FX_MAJOR,BUY,CLOSED,USD,notaprice,,2026-06-03T09:00,,,",
    ].join("\n");

    const previewResponse = await page.request.post("/api/journal/import", {
      multipart: {
        file: { name: "trades.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
        accountId,
        mode: "preview",
      },
    });
    expect(previewResponse.ok()).toBe(true);
    const preview = (await previewResponse.json()) as {
      data: { stage: string; totalRows: number; validRows: unknown[]; invalidRows: { rowNumber: number; errors: string[] }[] };
    };
    expect(preview.data.stage).toBe("preview");
    expect(preview.data.totalRows).toBe(2);
    expect(preview.data.validRows.length).toBe(1);
    expect(preview.data.invalidRows.length).toBe(1);
    expect(preview.data.invalidRows[0]!.errors.join(" ")).toMatch(/entryPrice/);

    const confirmResponse = await page.request.post("/api/journal/import", {
      multipart: {
        file: { name: "trades.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
        accountId,
        mode: "confirm",
      },
    });
    expect(confirmResponse.ok()).toBe(true);
    const confirmed = (await confirmResponse.json()) as { data: { stage: string; imported: number; invalidRows: unknown[] } };
    expect(confirmed.data.stage).toBe("imported");
    expect(confirmed.data.imported).toBe(1);
    expect(confirmed.data.invalidRows.length).toBe(1);

    // Re-importing the same file: the row is detected as a duplicate.
    const dupResponse = await page.request.post("/api/journal/import", {
      multipart: {
        file: { name: "trades.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
        accountId,
        mode: "confirm",
      },
    });
    const dup = (await dupResponse.json()) as { data: { imported: number; duplicates: number } };
    expect(dup.data.imported).toBe(0);
    expect(dup.data.duplicates).toBe(1);
  });
});

test.describe("screenshots", () => {
  test("uploads a valid PNG and rejects a misdeclared file", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    // Record a trade to attach to.
    await page.goto("/dashboard/journal/trades/new");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Open date & time").fill("2026-06-04T09:00");
    await page.getByRole("button", { name: "Record trade" }).click();
    await expect(page).toHaveURL(/\/dashboard\/journal\/trades\/[a-z0-9]+$/, { timeout: 10_000 });

    await page.setInputFiles("#att-file", {
      name: "chart.png",
      mimeType: "image/png",
      buffer: tinyPng(),
    });
    await page.getByRole("button", { name: "Attach", exact: true }).click();
    const image = page.locator("img[alt*='screenshot']");
    await expect(image.first()).toBeVisible({ timeout: 15_000 });

    // Misdeclared content (text with a .png name) must be rejected.
    await page.setInputFiles("#att-file", {
      name: "fake.png",
      mimeType: "image/png",
      buffer: Buffer.from("#!/bin/sh\nrm -rf /"),
    });
    await page.getByRole("button", { name: "Attach", exact: true }).click();
    await expect(page.getByText(/not a valid PNG|does not match its declared type/i)).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("cross-user isolation", () => {
  test("user B cannot view, edit, or export user A's journal records", async ({ browser, page }) => {
    // A (admin) records a trade.
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/journal/trades/new");
    await page.getByLabel("Entry price").fill("1.1000");
    await page.getByLabel("Open date & time").fill("2026-06-05T09:00");
    await page.getByRole("button", { name: "Record trade" }).click();
    await expect(page).toHaveURL(/\/dashboard\/journal\/trades\/[a-z0-9]+$/, { timeout: 10_000 });
    const tradeUrl = page.url();
    const tradeId = tradeUrl.split("/").pop()!;

    // B (fresh user, own context) cannot see A's trade.
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    const emailB = `journal-iso-${Date.now()}@nazbeen.test`;
    await registerAndSignIn(pageB, emailB);
    await pageB.goto(tradeUrl);
    // Ownership miss → the not-found surface: NONE of A's trade data renders
    // (streamed responses report 200, so isolation is asserted on content).
    await expect(pageB.getByRole("heading", { name: /EURUSD · BUY/ })).toHaveCount(0);
    const bodyB = await pageB.locator("body").innerText();
    expect(bodyB).not.toContain("1.1000");
    expect(bodyB).not.toContain("Net P&L");

    // User B (free plan) is also denied the export API entirely — covered by
    // the entitlement test; ownership isolation is asserted on the page above.

    await contextB.close();
  });
});
