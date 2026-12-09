import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { config } from "dotenv";

/**
 * DB-backed two-factor lifecycle: enrol -> confirm -> challenge (TOTP and
 * recovery code) -> single-use ticket -> disable. Runs against the configured
 * DATABASE_URL like the other `*-db.test.ts` suites and removes its rows.
 */

config();
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1]
  : process.env.DATABASE_URL;
process.env.DATABASE_URL = realDatabaseUrl;

// The 2FA service emails security alerts; keep the DB test hermetic.
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(async () => ({ delivered: true, provider: "test" })),
  securityAlertEmail: vi.fn(() => ({ to: "test", subject: "test", text: "test" })),
}));

// Resolve after DATABASE_URL points at the real database: `@/lib/db` reads it
// at import time.
const { db } = await import("@/lib/db");
const { env } = await import("@/lib/env");
const { hashPassword } = await import("@/lib/security/password");
const { hashRecoveryCode } = await import("@/lib/security/recovery-codes");
const { totpCode } = await import("@/lib/security/totp");
const { verifyTwoFactorTicket } = await import("@/lib/security/two-factor-ticket");
const {
  confirmEnrollment,
  consumeLoginTicket,
  createLoginChallenge,
  disableTwoFactor,
  getTwoFactorSummary,
  issueSessionTicket,
  startEnrollment,
  verifyLoginChallenge,
} = await import("@/modules/auth/two-factor");

const PASSWORD = "Lifecycle-Probe-2026";
const EMAIL = `2fa-lifecycle-${Date.now()}@example.invalid`;
let userId = "";

/** A code that is definitely not the live one. */
function wrongCode(): string {
  const live = totpCode("JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP");
  const lastDigit = Number(live.at(-1) ?? "0");
  return `${live.slice(0, -1)}${(lastDigit + 5) % 10}`;
}

async function newChallenge(remember = false): Promise<string> {
  const challenge = await db.twoFactorChallenge.create({
    data: { userId, remember, expiresAt: new Date(Date.now() + 60_000) },
    select: { id: true },
  });
  return challenge.id;
}

/**
 * Codes are only accepted once per 30-second step, and earlier tests in this
 * file consume steps. Clearing the replay guard lets a test start from the
 * current step instead of sleeping for the window to advance.
 */
async function clearReplayGuard(): Promise<void> {
  await db.userTwoFactor.update({ where: { userId }, data: { lastUsedStep: null } });
}

beforeAll(async () => {
  const user = await db.user.create({
    data: {
      email: EMAIL,
      name: "2FA Lifecycle Probe",
      passwordHash: await hashPassword(PASSWORD),
      role: "STUDENT",
      status: "ACTIVE",
    },
    select: { id: true },
  });
  userId = user.id;
}, 60_000);

afterAll(async () => {
  if (!userId) return;
  await db.notification.deleteMany({ where: { userId } });
  await db.auditLog.deleteMany({ where: { targetId: userId } });
  // Recovery codes, challenges and the secret cascade with the user.
  await db.user.deleteMany({ where: { id: userId } });
  await db.$disconnect();
}, 60_000);

describe("two-factor lifecycle", () => {
  let secret = "";

  it("starts enrolment with a scannable secret", async () => {
    const result = await startEnrollment(userId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    secret = result.secret;
    expect(result.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(result.uri.startsWith("otpauth://totp/")).toBe(true);
    expect(result.qrDataUrl.startsWith("data:image/png;base64,")).toBe(true);
    await expect(getTwoFactorSummary(userId)).resolves.toMatchObject({ enabled: false });
  });

  it("rejects a wrong code and confirms with a live one", async () => {
    const wrong = await confirmEnrollment(userId, wrongCode());
    expect(wrong.ok).toBe(false);

    const result = await confirmEnrollment(userId, totpCode(secret));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.recoveryCodes).toHaveLength(10);

    const summary = await getTwoFactorSummary(userId);
    expect(summary.enabled).toBe(true);
    expect(summary.recoveryCodesRemaining).toBe(10);
  });

  it("signs the pending challenge cookie with the auth secret", async () => {
    const { ticket, expiresAt } = await createLoginChallenge(userId, true);
    const payload = verifyTwoFactorTicket(ticket, env.AUTH_SECRET);
    expect(payload).toMatchObject({ userId });
    expect(payload?.expiresAt).toBe(expiresAt.getTime());
  });

  it("drives a challenge to a single-use session ticket", async () => {
    await clearReplayGuard();
    const challengeId = await newChallenge(true);

    const unknown = await verifyLoginChallenge("missing-challenge", userId, totpCode(secret));
    expect(unknown.ok).toBe(false);

    const rejected = await verifyLoginChallenge(challengeId, userId, wrongCode());
    expect(rejected.ok).toBe(false);

    const verified = await verifyLoginChallenge(challengeId, userId, totpCode(secret));
    expect(verified).toMatchObject({ ok: true, remember: true });

    const ticket = issueSessionTicket(challengeId, userId);
    await expect(consumeLoginTicket(ticket)).resolves.toEqual({ userId, remember: true });
    // One-time: the same ticket cannot mint a second session.
    await expect(consumeLoginTicket(ticket)).resolves.toBeNull();
  });

  it("rejects a replayed authenticator code", async () => {
    await clearReplayGuard();
    const code = totpCode(secret);
    const first = await verifyLoginChallenge(await newChallenge(), userId, code);
    expect(first.ok).toBe(true);

    const replay = await verifyLoginChallenge(await newChallenge(), userId, code);
    expect(replay.ok).toBe(false);
  });

  it("accepts a recovery code exactly once", async () => {
    // Insert a known plaintext code so the test can actually type it.
    const recoveryCode = "ABCDE-FGHJK-LMNPQ";
    const pepper = env.TOTP_ENCRYPTION_KEY ?? env.AUTH_SECRET;
    await db.recoveryCode.create({
      data: { userId, codeHash: hashRecoveryCode(recoveryCode, pepper) },
    });

    const first = await verifyLoginChallenge(await newChallenge(), userId, recoveryCode);
    expect(first.ok).toBe(true);

    const second = await verifyLoginChallenge(await newChallenge(), userId, "abcde fghjk lmnpq");
    expect(second.ok).toBe(false);
  });

  it("disables with password and a live recovery code, clearing every artefact", async () => {
    const recoveryCode = "ZZZZZ-22222-33333";
    const pepper = env.TOTP_ENCRYPTION_KEY ?? env.AUTH_SECRET;
    await db.recoveryCode.create({
      data: { userId, codeHash: hashRecoveryCode(recoveryCode, pepper) },
    });

    const wrongPassword = await disableTwoFactor(userId, {
      password: "definitely-not-the-password",
      code: recoveryCode,
    });
    expect(wrongPassword.ok).toBe(false);

    const result = await disableTwoFactor(userId, { password: PASSWORD, code: recoveryCode });
    expect(result.ok).toBe(true);

    expect(await db.userTwoFactor.count({ where: { userId } })).toBe(0);
    expect(await db.recoveryCode.count({ where: { userId } })).toBe(0);
    expect(await db.twoFactorChallenge.count({ where: { userId } })).toBe(0);
  }, 30_000);
}, 60_000);
