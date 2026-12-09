import "server-only";

import QRCode from "qrcode";
import { SITE } from "@/config/site";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { securityAlertEmail, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { createNotification } from "@/lib/notifications";
import { verifyPassword } from "@/lib/security/password";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  recoveryHashesMatch,
} from "@/lib/security/recovery-codes";
import { createSecretBox } from "@/lib/security/secret-box";
import { generateTotpSecret, totpUri, verifyTotpCode } from "@/lib/security/totp";
import { signTwoFactorTicket, verifyTwoFactorTicket } from "@/lib/security/two-factor-ticket";

/**
 * Optional TOTP second factor (authenticator apps).
 *
 * Design notes:
 * - The shared secret is encrypted at rest (AES-256-GCM); recovery codes are
 *   stored as peppered HMAC digests.
 * - Login is two-step: the password step only creates a short-lived challenge;
 *   a session is issued by a one-time ticket after the code verifies.
 * - `lastUsedStep` rejects replay of an accepted code inside its time window.
 * - Every state change is audited and the account holder is notified.
 */

const log = logger.child("two-factor");

const box = createSecretBox(env.TOTP_ENCRYPTION_KEY ?? env.AUTH_SECRET);
const RECOVERY_PEPPER = env.TOTP_ENCRYPTION_KEY ?? env.AUTH_SECRET;

export const TWO_FACTOR_CHALLENGE_TTL_MS = 5 * 60_000;
export const TWO_FACTOR_MAX_ATTEMPTS = 5;

export type TwoFactorResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };

/** `lastUsedStep` is stored as BIGINT; the verifier works in Number steps. */
function toStepNumber(value: bigint | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return Number(value);
}

export interface TwoFactorSummary {
  enabled: boolean;
  confirmedAt: Date | null;
  recoveryCodesRemaining: number;
}

export async function getTwoFactorSummary(userId: string): Promise<TwoFactorSummary> {
  const [record, recoveryCodesRemaining] = await Promise.all([
    db.userTwoFactor.findUnique({ where: { userId }, select: { confirmedAt: true } }),
    db.recoveryCode.count({ where: { userId, usedAt: null } }),
  ]);
  return {
    enabled: Boolean(record?.confirmedAt),
    confirmedAt: record?.confirmedAt ?? null,
    recoveryCodesRemaining,
  };
}

export async function startEnrollment(
  userId: string,
): Promise<TwoFactorResult<{ secret: string; uri: string; qrDataUrl: string }>> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user) return { ok: false, message: "Account not found." };

  const existing = await db.userTwoFactor.findUnique({
    where: { userId },
    select: { confirmedAt: true },
  });
  if (existing?.confirmedAt) {
    return { ok: false, message: "Two-factor authentication is already enabled." };
  }

  // A fresh secret replaces any abandoned setup attempt.
  const secret = generateTotpSecret();
  const secretCipher = box.encrypt(secret);
  await db.userTwoFactor.upsert({
    where: { userId },
    create: { userId, secretCipher },
    update: { secretCipher, confirmedAt: null, lastUsedStep: null },
  });

  const uri = totpUri({ secret, accountName: user.email, issuer: SITE.name });
  const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 240 });
  return { ok: true, secret, uri, qrDataUrl };
}

export async function confirmEnrollment(
  userId: string,
  code: string,
): Promise<TwoFactorResult<{ recoveryCodes: string[] }>> {
  const record = await db.userTwoFactor.findUnique({
    where: { userId },
    select: { secretCipher: true, confirmedAt: true, lastUsedStep: true },
  });
  if (!record) {
    return { ok: false, message: "No setup is in progress. Start the setup again." };
  }
  if (record.confirmedAt) {
    return { ok: false, message: "Two-factor authentication is already enabled." };
  }

  const secret = box.decrypt(record.secretCipher);
  const verified = verifyTotpCode(secret, code, { minStep: toStepNumber(record.lastUsedStep) });
  if (!verified.ok || verified.step === undefined) {
    return { ok: false, message: "That code is not valid. Check the app's clock and try again." };
  }

  const recoveryCodes = generateRecoveryCodes();
  const hashedCodes = recoveryCodes.map((recoveryCode) => ({
    userId,
    codeHash: hashRecoveryCode(recoveryCode, RECOVERY_PEPPER),
  }));

  await db.$transaction([
    db.userTwoFactor.update({
      where: { userId },
      data: { confirmedAt: new Date(), lastUsedStep: BigInt(verified.step) },
    }),
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.recoveryCode.createMany({ data: hashedCodes }),
  ]);

  await notifySecurityChange(userId, {
    auditAction: "auth.2fa_enabled",
    title: "Two-factor authentication enabled",
    message:
      "Sign-in now requires a code from your authenticator app. Store your recovery codes somewhere safe.",
    emailEvent: "Two-factor authentication was enabled",
    emailDetail:
      "From now on, signing in requires a code from your authenticator app. If this wasn't you, disable it from Settings and change your password.",
  });

  return { ok: true, recoveryCodes };
}

export async function disableTwoFactor(
  userId: string,
  input: { password: string; code: string },
): Promise<TwoFactorResult> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user?.passwordHash || !(await verifyPassword(input.password, user.passwordHash))) {
    return { ok: false, message: "Your password is incorrect." };
  }

  const record = await db.userTwoFactor.findUnique({
    where: { userId },
    select: { secretCipher: true, confirmedAt: true, lastUsedStep: true },
  });
  if (!record?.confirmedAt) {
    return { ok: false, message: "Two-factor authentication is not enabled." };
  }

  const secret = box.decrypt(record.secretCipher);
  const totp = verifyTotpCode(secret, input.code, { minStep: toStepNumber(record.lastUsedStep) });
  if (!totp.ok && !(await consumeRecoveryCode(userId, input.code))) {
    return {
      ok: false,
      message: "Enter a current authenticator code or one unused recovery code.",
    };
  }

  await db.$transaction([
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.twoFactorChallenge.deleteMany({ where: { userId } }),
    db.userTwoFactor.delete({ where: { userId } }),
  ]);

  await notifySecurityChange(userId, {
    auditAction: "auth.2fa_disabled",
    title: "Two-factor authentication disabled",
    message: "Sign-in no longer requires an authenticator code on this account.",
    emailEvent: "Two-factor authentication was disabled",
    emailDetail:
      "Sign-in no longer requires an authenticator code. If this wasn't you, change your password immediately.",
  });

  return { ok: true };
}

export async function regenerateRecoveryCodes(
  userId: string,
  password: string,
): Promise<TwoFactorResult<{ recoveryCodes: string[] }>> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    return { ok: false, message: "Your password is incorrect." };
  }

  const record = await db.userTwoFactor.findUnique({
    where: { userId },
    select: { confirmedAt: true },
  });
  if (!record?.confirmedAt) {
    return { ok: false, message: "Two-factor authentication is not enabled." };
  }

  const recoveryCodes = generateRecoveryCodes();
  await db.$transaction([
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.recoveryCode.createMany({
      data: recoveryCodes.map((recoveryCode) => ({
        userId,
        codeHash: hashRecoveryCode(recoveryCode, RECOVERY_PEPPER),
      })),
    }),
  ]);

  await notifySecurityChange(userId, {
    auditAction: "auth.2fa_recovery_regenerated",
    title: "Recovery codes replaced",
    message: "New recovery codes were generated; previous codes no longer work.",
    emailEvent: "Recovery codes were replaced",
    emailDetail:
      "New two-factor recovery codes were generated and older codes stopped working. If this wasn't you, change your password immediately.",
  });

  return { ok: true, recoveryCodes };
}

// ---------------------------------------------------------------------------
// Login challenge (password step -> code step -> session ticket)
// ---------------------------------------------------------------------------

export async function createLoginChallenge(
  userId: string,
  remember: boolean,
): Promise<{ ticket: string; expiresAt: Date }> {
  // Opportunistic cleanup: challenges are only useful for minutes.
  await db.twoFactorChallenge
    .deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } } })
    .catch(() => undefined);

  const expiresAt = new Date(Date.now() + TWO_FACTOR_CHALLENGE_TTL_MS);
  const challenge = await db.twoFactorChallenge.create({
    data: { userId, remember, expiresAt },
    select: { id: true },
  });
  const ticket = signTwoFactorTicket(
    { challengeId: challenge.id, userId, expiresAt: expiresAt.getTime() },
    env.AUTH_SECRET,
  );
  return { ticket, expiresAt };
}

export async function verifyLoginChallenge(
  challengeId: string,
  userId: string,
  code: string,
): Promise<{ ok: true; remember: boolean } | { ok: false; retry: boolean; message: string }> {
  const challenge = await db.twoFactorChallenge.findFirst({
    where: { id: challengeId, userId },
    select: {
      id: true,
      attempts: true,
      expiresAt: true,
      verifiedAt: true,
      sessionIssuedAt: true,
      remember: true,
      user: {
        select: {
          twoFactor: { select: { secretCipher: true, confirmedAt: true, lastUsedStep: true } },
        },
      },
    },
  });

  if (
    !challenge ||
    challenge.verifiedAt ||
    challenge.sessionIssuedAt ||
    challenge.expiresAt <= new Date() ||
    !challenge.user.twoFactor?.confirmedAt
  ) {
    return { ok: false, retry: false, message: "This sign-in attempt expired. Sign in again." };
  }
  if (challenge.attempts >= TWO_FACTOR_MAX_ATTEMPTS) {
    return { ok: false, retry: false, message: "Too many incorrect codes. Sign in again." };
  }

  await db.twoFactorChallenge.update({
    where: { id: challenge.id },
    data: { attempts: { increment: 1 } },
  });

  const secret = box.decrypt(challenge.user.twoFactor.secretCipher);
  const totp = verifyTotpCode(secret, code, {
    minStep: toStepNumber(challenge.user.twoFactor.lastUsedStep),
  });

  if (totp.ok && totp.step !== undefined) {
    await db.$transaction([
      db.twoFactorChallenge.update({
        where: { id: challenge.id },
        data: { verifiedAt: new Date() },
      }),
      db.userTwoFactor.update({
        where: { userId },
        data: { lastUsedStep: BigInt(totp.step) },
      }),
    ]);
    return { ok: true, remember: challenge.remember };
  }

  if (await consumeRecoveryCode(userId, code)) {
    await db.twoFactorChallenge.update({
      where: { id: challenge.id },
      data: { verifiedAt: new Date() },
    });
    await writeAudit({
      actorId: userId,
      action: "auth.2fa_recovery_used",
      targetType: "user",
      targetId: userId,
      outcome: "SUCCESS",
    });
    return { ok: true, remember: challenge.remember };
  }

  const remaining = Math.max(0, TWO_FACTOR_MAX_ATTEMPTS - challenge.attempts - 1);
  log.warn("two-factor code rejected", { userId, remaining });
  return {
    ok: false,
    retry: remaining > 0,
    message:
      remaining > 0
        ? `That code is not valid. ${remaining} attempt${remaining === 1 ? "" : "s"} left.`
        : "Too many incorrect codes. Sign in again.",
  };
}

/**
 * Short-lived, single-purpose ticket for the just-verified challenge. The
 * challenge row itself stays authoritative (one-time `sessionIssuedAt`).
 */
export function issueSessionTicket(challengeId: string, userId: string): string {
  return signTwoFactorTicket(
    { challengeId, userId, expiresAt: Date.now() + 60_000 },
    env.AUTH_SECRET,
  );
}

/**
 * Consumes a ticket minted after the code step exactly once. Auth.js calls this
 * from `authorize()` before issuing a JWT.
 */
export async function consumeLoginTicket(
  ticket: string,
): Promise<{ userId: string; remember: boolean } | null> {
  const payload = verifyTwoFactorTicket(ticket, env.AUTH_SECRET);
  if (!payload) return null;

  const consumed = await db.twoFactorChallenge.updateMany({
    where: {
      id: payload.challengeId,
      userId: payload.userId,
      verifiedAt: { not: null },
      sessionIssuedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { sessionIssuedAt: new Date() },
  });
  if (consumed.count !== 1) return null;

  const row = await db.twoFactorChallenge.findUnique({
    where: { id: payload.challengeId },
    select: { remember: true },
  });
  return row ? { userId: payload.userId, remember: row.remember } : null;
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const normalized = code.replace(/[^A-Za-z0-9]/g, "");
  if (normalized.length < 10) return false;

  const candidateHash = hashRecoveryCode(code, RECOVERY_PEPPER);
  const unused = await db.recoveryCode.findMany({
    where: { userId, usedAt: null },
    select: { id: true, codeHash: true },
  });
  const match = unused.find((row) => recoveryHashesMatch(row.codeHash, candidateHash));
  if (!match) return false;

  const consumed = await db.recoveryCode.updateMany({
    where: { id: match.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return consumed.count === 1;
}

async function notifySecurityChange(
  userId: string,
  change: {
    auditAction: string;
    title: string;
    message: string;
    emailEvent: string;
    emailDetail: string;
  },
): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user) return;

  await createNotification({
    userId,
    type: "SECURITY_ALERT",
    title: change.title,
    message: change.message,
    actionUrl: "/dashboard/settings",
  });

  await writeAudit({
    actorId: userId,
    actorEmail: user.email,
    action: change.auditAction,
    targetType: "user",
    targetId: userId,
  });

  await sendEmail(
    securityAlertEmail({
      to: user.email,
      event: change.emailEvent,
      detail: change.emailDetail,
    }),
  );
}
