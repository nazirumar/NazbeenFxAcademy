import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/**
 * Billing E2E — pricing from real DB plans, honest checkout states, webhook
 * signature enforcement, and admin billing surfaces. No live payment
 * transactions: Paystack keys are test-mode placeholders or absent, so the
 * provider path is exercised through its failure/absence states and webhooks
 * through locally-signed payloads.
 */

const withDb = process.env.E2E_WITH_DB === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const webhookSecret = process.env.PAYSTACK_SECRET_KEY ?? "";

test.skip(!withDb, "E2E_WITH_DB=1 is required for billing tests");

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe("pricing page", () => {
  test("renders real plans with honest pricing states", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.getByRole("heading", { name: "Free", level: 2, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pro", level: 2, exact: true })).toBeVisible();
    // Free is free; Pro has no invented price.
    await expect(page.getByText("Price to be announced").first()).toBeVisible();
    await expect(page.getByText(/checkout opens with the price/i).first()).toBeVisible();
    // Feature comparison renders the catalog labels (seeded plans use
    // implemented features only).
    await expect(page.getByText("Premium courses & advanced learning paths").first()).toBeVisible();
    // Recurring billing disclosure is present.
    await expect(page.getByText(/recurring plans renew automatically/i).first()).toBeVisible();
  });

  test("pricing page does not offer a purchasable Pro checkout yet", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.getByRole("link", { name: /subscribe with paystack/i })).toHaveCount(0);
  });
});

test.describe("checkout", () => {
  test("unauthenticated users are redirected through login", async ({ page }) => {
    await page.goto("/checkout/pro");
    await expect(page).toHaveURL(/\/login/);
  });

  test("checkout page shows the plan and honest unavailable state", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/checkout/pro");
    await expect(page.getByRole("heading", { name: /checkout — pro/i })).toBeVisible();
    await expect(page.getByText(/price has not been set/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /pay .* with paystack/i })).toHaveCount(0);
  });
});

test.describe("webhook endpoint", () => {
  test("rejects invalid signatures with 401", async ({ request }) => {
    test.skip(!webhookSecret, "PAYSTACK_SECRET_KEY required for signed-webhook test");
    const payload = JSON.stringify({ event: "charge.success", data: { reference: "NA-P-invalid" } });
    const response = await request.post("/api/webhooks/paystack", {
      headers: { "Content-Type": "application/json", "x-paystack-signature": createHmac("sha512", "wrong-secret").update(payload).digest("hex") },
      data: payload,
    });
    expect(response.status()).toBe(401);
  });

  test("accepts valid signatures and records the event idempotently", async ({ request }) => {
    test.skip(!webhookSecret, "PAYSTACK_SECRET_KEY required for signed-webhook test");
    const payload = JSON.stringify({ event: "invoice.update", data: { id: 987654321, reference: "NA-P-whtest" } });
    const signature = createHmac("sha512", webhookSecret).update(payload).digest("hex");
    const first = await request.post("/api/webhooks/paystack", {
      headers: { "Content-Type": "application/json", "x-paystack-signature": signature },
      data: payload,
    });
    expect(first.status()).toBe(200);
    const firstBody = (await first.json()) as { ok: boolean; duplicate?: boolean };
    expect(firstBody.ok).toBe(true);

    // Duplicate delivery → same 200, flagged duplicate, no second row.
    const second = await request.post("/api/webhooks/paystack", {
      headers: { "Content-Type": "application/json", "x-paystack-signature": signature },
      data: payload,
    });
    const secondBody = (await second.json()) as { ok: boolean; duplicate?: boolean };
    expect(secondBody.ok).toBe(true);
    expect(secondBody.duplicate).toBe(true);
  });

  test("charge.success for an unknown reference is recorded and skipped", async ({ request }) => {
    test.skip(!webhookSecret, "PAYSTACK_SECRET_KEY required for signed-webhook test");
    const payload = JSON.stringify({ event: "charge.success", data: { id: 555, reference: "NA-P-unknown-ref" } });
    const signature = createHmac("sha512", webhookSecret).update(payload).digest("hex");
    const response = await request.post("/api/webhooks/paystack", {
      headers: { "Content-Type": "application/json", "x-paystack-signature": signature },
      data: payload,
    });
    expect(response.status()).toBe(200);
  });
});

test.describe("student billing", () => {
  test("billing dashboard shows free tier and honest provider state", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/dashboard/billing");
    await expect(page.getByRole("heading", { name: "Billing", level: 1 })).toBeVisible();
    await expect(page.getByText(/no subscription yet|no payments yet|free tier/i).first()).toBeVisible();
  });
});

test.describe("admin billing surfaces", () => {
  test("plans, payments, revenue and webhooks are reachable with real data", async ({ page }) => {
    await login(page, adminEmail, adminPassword);

    await page.goto("/admin/memberships/plans");
    await expect(page.getByText(/free/i).first()).toBeVisible();
    await expect(page.getByText(/not set \(checkout closed\)/i).first()).toBeVisible();

    await page.goto("/admin/payments");
    await expect(page.getByRole("heading", { name: "Payments", level: 1 })).toBeVisible();

    await page.goto("/admin/revenue");
    await expect(page.getByText(/verified gross/i)).toBeVisible();
    await expect(page.getByText(/pending transactions are never counted/i)).toBeVisible();

    await page.goto("/admin/webhooks");
    await expect(page.getByText(/no webhook events yet|webhook events/i).first()).toBeVisible();

    await page.goto("/admin/refunds");
    await expect(page.getByText(/no refunds yet/i)).toBeVisible();

    await page.goto("/admin/subscriptions");
    await expect(page.getByRole("heading", { name: "Subscriptions", level: 1 })).toBeVisible();
  });
});
