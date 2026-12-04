import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";

config({ path: ".env.local" });

/**
 * Proves Neon Realtime end to end: a notification written directly to Postgres
 * reaches an open dashboard without a reload, and well before the bell's
 * 60-second fallback poll. Requires the dev seed (demo student) and a branch
 * with Realtime enabled (`NEXT_PUBLIC_NEON_REALTIME_URL`).
 */

const withDb = process.env.E2E_WITH_DB === "1";
const realtimeConfigured = Boolean(process.env.NEXT_PUBLIC_NEON_REALTIME_URL);
const demoEmail = "demo.student@nazbeen.example";
const demoPassword = process.env.E2E_DEMO_PASSWORD ?? "Nazbeen-Demo-2026";

test.skip(
  !withDb || !realtimeConfigured,
  "E2E_WITH_DB=1 and NEXT_PUBLIC_NEON_REALTIME_URL are required",
);

async function login(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(demoEmail);
  await page.getByLabel("Password", { exact: true }).fill(demoPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/);
}

test.describe("neon realtime", () => {
  test("a new notification appears live without a reload", async ({ page }) => {
    const db = new PrismaClient();
    const title = `Realtime check ${Date.now()}`;
    let notificationId: string | null = null;

    try {
      await login(page);

      const bell = page.getByRole("button", { name: /Notifications/ });
      await expect(bell).toBeVisible();
      // Let the live subscription connect (the fallback poll is 60 s away).
      await page.waitForTimeout(2_000);

      const student = await db.user.findUniqueOrThrow({
        where: { email: demoEmail },
        select: { id: true },
      });

      const created = await db.notification.create({
        data: {
          userId: student.id,
          title,
          message: "Inserted by the realtime E2E test.",
          type: "ANNOUNCEMENT",
        },
        select: { id: true },
      });
      notificationId = created.id;

      // No reload, no navigation: the sealed live query must refresh the bell
      // (the fallback poll is a full 60 s away).
      await bell.click();
      await expect(page.getByText(title)).toBeVisible({ timeout: 15_000 });
    } finally {
      if (notificationId) {
        await db.notification.delete({ where: { id: notificationId } }).catch(() => undefined);
      }
      await db.$disconnect();
    }
  });
});
