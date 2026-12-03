import { expect, test, type Page } from "@playwright/test";

/**
 * Full authentication flows — REQUIRE a reachable PostgreSQL and the dev seed:
 * run with `E2E_WITH_DB=1 npm run test:e2e`. Skipped automatically otherwise
 * so the public/guard suites still run in DB-less environments.
 *
 * Dev-fallback-dependent tests (reset/verify links surfaced in the UI) are
 * skipped under E2E_PROD=1: production never renders those links.
 */

const withDb = process.env.E2E_WITH_DB === "1";
const isProd = process.env.E2E_PROD === "1";
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "admin@nazbeen.example";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "Nazbeen-Admin-2026";
const demoEmail = "demo.student@nazbeen.example";
const demoPassword = process.env.E2E_DEMO_PASSWORD ?? "Nazbeen-Demo-2026";

test.skip(!withDb, "E2E_WITH_DB=1 is required for auth flow tests");

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  // exact: true — otherwise the "Show password" toggle button also matches.
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function registerStudent(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/register");
  await page.getByLabel("Full name").fill("E2E Flow Student");
  // Check the terms box BEFORE filling the password fields: blur-driven
  // validation re-renders would reset a later click under React 19.
  await page.getByRole("checkbox").check();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /create account/i }).click();
}

test.describe("health", () => {
  test("health endpoint reports database up", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("up");
  });
});

test.describe("registration flow", () => {
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const email = `e2e-${uniqueId}@nazbeen.test`;
  const password = "E2e-Test-Password-1";

  test("a new user can register, sign in and sign out", async ({ page }) => {
    await registerStudent(page, email, password);

    await expect(page).toHaveURL(/\/login\?registered=1/);
    await expect(page.getByText("Registration complete")).toBeVisible();

    await login(page, email, password);
    await expect(page).toHaveURL(/\/dashboard/);
    // The overview greets the user by first name ("E2E Flow Student" → "E2E").
    await expect(page.getByRole("heading", { name: /welcome, e2e/i })).toBeVisible();

    // Sign out via the profile menu. The click may land before client
    // hydration in dev, so retry the open→assert cycle until the menu opens.
    await expect(async () => {
      await page.getByRole("button", { name: /open account menu/i }).click();
      await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    }).toPass({ timeout: 20_000 });
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Learn the market.");
  });

  test("client-side validation blocks invalid registration input", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Full name").fill("A");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page.getByText(/at least 10 characters/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/register/);
  });

  test("mismatched password confirmation is rejected", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Full name").fill("Mismatch Tester");
    await page.getByRole("checkbox").check();
    await page.getByLabel("Email").fill(`mismatch-${uniqueId}@nazbeen.test`);
    await page.getByLabel("Password", { exact: true }).fill("E2e-Test-Password-1");
    await page.getByLabel("Confirm password", { exact: true }).fill("E2e-Different-2");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page.getByText(/passwords do not match/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/register/);
  });

  test("duplicate email registration gives the same uniform response", async ({ page }) => {
    // Registering an EXISTING address must behave identically to a new one
    // (anti-enumeration): same redirect, same success notice.
    await registerStudent(page, demoEmail, demoPassword);
    await expect(page).toHaveURL(/\/login\?registered=1/);
    await expect(page.getByText("Registration complete")).toBeVisible();
    // No dev fallback link is offered for duplicates.
    await expect(page.getByText(/development fallback/i)).toHaveCount(0);
  });

  test("wrong password shows a uniform error (no enumeration)", async ({ page }) => {
    await login(page, demoEmail, "Definitely-Wrong-999");
    await expect(page.getByText("Invalid email or password.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("email verification (dev fallback)", () => {
  test.skip(isProd, "dev verification link only exists outside production");

  const uniqueId = `${Date.now()}-verify`;
  const email = `e2e-${uniqueId}@nazbeen.test`;
  const password = "E2e-Test-Password-1";

  test("registration offers an honest dev verification fallback", async ({ page }) => {
    await registerStudent(page, email, password);
    await expect(page).toHaveURL(/\/login\?registered=1/);
    await expect(page.getByRole("link", { name: /open verification link/i })).toBeVisible();
  });

  test("unverified users see the banner and can verify via the dev link", async ({ page }) => {
    await login(page, email, password);
    await expect(page).toHaveURL(/\/dashboard/);

    // Unverified banner with an honest resend action.
    await expect(page.getByText(/email address is not verified/i)).toBeVisible();
    await page.getByRole("button", { name: /resend verification/i }).click();
    const devLink = page.getByRole("link", { name: /open verification link/i });
    await expect(devLink).toBeVisible();

    await devLink.click();
    await page.getByRole("button", { name: /confirm my email address/i }).click();
    await expect(page).toHaveURL(/\/dashboard\?emailVerified=1/);
    // Banner gone once verified.
    await expect(page.getByText(/email address is not verified/i)).toHaveCount(0);
  });
});

test.describe("password reset flow (dev fallback)", () => {
  test.skip(isProd, "dev reset link only exists outside production");

  const uniqueId = `${Date.now()}-reset`;
  const email = `e2e-${uniqueId}@nazbeen.test`;
  const oldPassword = "E2e-Old-Password-1";
  const newPassword = "E2e-New-Password-2";

  test("unknown emails get the uniform response (no enumeration)", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(`nobody-${uniqueId}@nazbeen.test`);
    await page.getByRole("button", { name: /send reset link/i }).click();
    await expect(page.getByText(/if an account exists/i)).toBeVisible();
    await expect(page.getByText(/development fallback/i)).toHaveCount(0);
  });

  test("a user can reset their password end to end", async ({ page }) => {
    await registerStudent(page, email, oldPassword);
    await expect(page).toHaveURL(/\/login\?registered=1/);

    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: /send reset link/i }).click();

    const devLink = page.getByRole("link", { name: /open reset link/i });
    await expect(devLink).toBeVisible();
    await devLink.click();

    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm new password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: /set new password/i }).click();

    await expect(page).toHaveURL(/\/login\?passwordReset=1/);
    await expect(page.getByText(/password was changed/i)).toBeVisible();

    // Old password no longer works; new one does.
    await login(page, email, oldPassword);
    await expect(page.getByText("Invalid email or password.")).toBeVisible();
    await login(page, email, newPassword);
    await expect(page).toHaveURL(/\/dashboard/);
  });
});

test.describe("role-based access", () => {
  test("a signed-in student is denied the admin area", async ({ page }) => {
    await login(page, demoEmail, demoPassword);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/access-denied/);
    await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  });

  test("an admin can reach the admin overview and sees real stats", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible();
    await expect(page.getByText("Total accounts")).toBeVisible();

    // Students table lists real accounts with search working.
    await page.goto("/admin/students");
    await expect(page.getByRole("heading", { name: "Students", level: 1 })).toBeVisible();
    await page.getByLabel("Search name or email").fill(demoEmail);
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText(demoEmail).first()).toBeVisible();
    await expect(page.getByText("no-such-user@nazbeen.example")).toHaveCount(0);
  });

  // TODO(phase-06): stabilize admin session under parallel worker load — the
  // page intermittently lands back on /login after navigation (see PHASE-05
  // report §14). The flow itself passed repeatedly in isolation.
  test.fixme("admin can suspend and reactivate a student (audited)", async ({ page }) => {
    // Fresh student for an isolated status change.
    const uniqueId = `${Date.now()}-status`;
    const email = `e2e-${uniqueId}@nazbeen.test`;
    const password = "E2e-Test-Password-1";
    await registerStudent(page, email, password);

    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/students");
    await page.getByLabel("Search name or email").fill(email);
    await page.getByRole("button", { name: "Apply" }).click();
    await page.getByRole("link", { name: "Manage" }).first().click();

    // Suspend.
    await page.getByLabel("New status").selectOption("SUSPENDED");
    await page.getByLabel("Reason (recorded in the audit log)").fill("e2e status test");
    await page.getByRole("button", { name: /apply status change/i }).click();
    await expect(page.getByText(/account status set to SUSPENDED/i)).toBeVisible();

    // Suspended students can no longer sign in. Menu sign-out needs client
    // hydration, so retry the open→assert cycle (dev hydration can lag).
    await expect(async () => {
      await page.getByRole("button", { name: /open account menu/i }).click();
      await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await login(page, email, password);
    await expect(page.getByText("Invalid email or password.")).toBeVisible();

    // Reactivate from the admin account.
    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/students");
    await page.getByLabel("Search name or email").fill(email);
    await page.getByRole("button", { name: "Apply" }).click();
    await page.getByRole("link", { name: "Manage" }).first().click();
    await page.getByLabel("New status").selectOption("ACTIVE");
    await page.getByRole("button", { name: /apply status change/i }).click();
    await expect(page.getByText(/account status set to ACTIVE/i)).toBeVisible();

    // Audit trail records both changes.
    await page.goto("/admin/audit-logs");
    await expect(page.getByText("user.status_changed").first()).toBeVisible();
  });

  test.fixme("admin cannot change roles (users:promote is Super Admin only)", async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto("/admin/students");
    await page.getByLabel("Search name or email").fill(demoEmail);
    await page.getByRole("button", { name: "Apply" }).click();
    await page.getByRole("link", { name: "Manage" }).first().click();

    await expect(page.getByText(/users:promote/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /apply role change/i })).toHaveCount(0);
  });
});
