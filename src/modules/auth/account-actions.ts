"use server";

import { redirect } from "next/navigation";
import { getAppBaseUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import {
  securityAlertEmail,
  sendEmail,
  verificationEmail,
} from "@/lib/email";
import { writeAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { createNotification } from "@/lib/notifications";
import { AUTH_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { verifyPassword, hashPassword } from "@/lib/security/password";
import { generateToken, TOKEN_TTL_SECONDS } from "@/lib/tokens";
import {
  changeEmailSchema,
  changePasswordSchema,
  deleteAccountSchema,
} from "@/modules/auth/schemas";
import { zodFieldErrors } from "@/modules/auth/helpers";
import { getCurrentUser } from "@/lib/authorization";
import { signOut } from "@/lib/auth";
import type { FormState } from "@/types/actions";

const log = logger.child("account");

function verificationBaseUrl(): string {
  return getAppBaseUrl();
}

// ---------------------------------------------------------------------------
// Change password (authenticated; invalidates all sessions)
// ---------------------------------------------------------------------------

export async function changePasswordAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=%2Fdashboard%2Fsettings");
  }

  const limit = await rateLimit(`change-password:${user.id}`, AUTH_RATE_LIMITS.changePassword);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const record = await db.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true, email: true },
  });
  if (!record?.passwordHash) {
    return { status: "error", message: "This account has no password set." };
  }

  const currentValid = await verifyPassword(parsed.data.currentPassword, record.passwordHash);
  if (!currentValid) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: { currentPassword: ["Current password is incorrect"] },
    };
  }

  const newPasswordHash = await hashPassword(parsed.data.newPassword);
  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: newPasswordHash, sessionVersion: { increment: 1 } },
  });

  await createNotification({
    userId: user.id,
    type: "SECURITY_ALERT",
    title: "Your password was changed",
    message:
      "Your account password was changed from Settings. For safety you have been signed out everywhere; sign back in with your new password.",
    actionUrl: "/login",
  });
  await writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.password_changed",
    targetType: "user",
    targetId: user.id,
  });
  await sendEmail(
    securityAlertEmail({
      to: record.email,
      event: "Your Nazbeen Academy password was changed",
      detail: "All sessions were signed out. If this wasn't you, reset your password immediately.",
    }),
  );

  log.info("password changed", { userId: user.id });
  await signOut({ redirectTo: "/login?passwordChanged=1" });
  return { status: "idle" };
}

// ---------------------------------------------------------------------------
// Change email (requires a verified address â€” sensitive action)
// ---------------------------------------------------------------------------

export async function changeEmailAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=%2Fdashboard%2Fsettings");
  }

  const limit = await rateLimit(`change-email:${user.id}`, AUTH_RATE_LIMITS.changeEmail);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = changeEmailSchema.safeParse({
    newEmail: formData.get("newEmail"),
    currentPassword: formData.get("currentPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const record = await db.user.findUnique({
    where: { id: user.id },
    select: { emailVerified: true, passwordHash: true, email: true },
  });
  if (!record?.passwordHash) {
    return { status: "error", message: "This account has no password set." };
  }
  if (!record.emailVerified) {
    return {
      status: "error",
      message:
        "Confirm your current email address first â€” changing it is a sensitive action and needs a verified account.",
    };
  }
  if (parsed.data.newEmail === record.email.toLowerCase()) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: { newEmail: ["That is already your email address"] },
    };
  }

  const currentValid = await verifyPassword(parsed.data.currentPassword, record.passwordHash);
  if (!currentValid) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: { currentPassword: ["Current password is incorrect"] },
    };
  }

  const clash = await db.user.findUnique({
    where: { email: parsed.data.newEmail },
    select: { id: true },
  });
  if (clash) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: { newEmail: ["That email is already in use"] },
    };
  }

  // Supersede previous unused email-change tokens.
  await db.emailVerificationToken.updateMany({
    where: { userId: user.id, purpose: "email_change", usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });

  const { token, tokenHash } = generateToken();
  await db.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash,
      purpose: "email_change",
      pendingEmail: parsed.data.newEmail,
      expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS.emailVerification * 1000),
    },
  });

  const verifyPath = `/verify-email?token=${encodeURIComponent(token)}`;
  const result = await sendEmail(
    verificationEmail({
      to: parsed.data.newEmail,
      name: user.name,
      verifyUrl: `${verificationBaseUrl()}${verifyPath}`,
      purpose: "email_change",
      expiresInHours: 24,
    }),
    verifyPath,
  );

  if (!result.delivered) {
    log.warn("email-change email not delivered", { reason: result.reason });
    if (result.devLink) {
      return {
        status: "success",
        message:
          "Email delivery is not configured on this deployment â€” the link below is the development fallback and was not actually emailed.",
        devLink: result.devLink,
      };
    }
    return {
      status: "success",
      message:
        "Almost done â€” but email delivery is not configured on this deployment, so the confirmation message cannot be sent automatically. Contact the platform operator.",
    };
  }

  return {
    status: "success",
    message: `We sent a confirmation link to ${parsed.data.newEmail}. The change applies after you open that link (valid for 24 hours).`,
  };
}

// ---------------------------------------------------------------------------
// Resend email verification (authenticated)
// ---------------------------------------------------------------------------

export async function resendVerificationAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const intent = String(formData.get("intent") ?? "resend");
  if (intent !== "resend") {
    return { status: "error", message: "Unsupported request." };
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=%2Fdashboard");
  }

  const limit = await rateLimit(`resend-verification:${user.id}`, AUTH_RATE_LIMITS.resendVerification);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const record = await db.user.findUnique({
    where: { id: user.id },
    select: { emailVerified: true, email: true, name: true },
  });
  if (!record) {
    return { status: "error", message: "Account not found." };
  }
  if (record.emailVerified) {
    return { status: "success", message: "Your email is already verified." };
  }

  // Supersede previous unused verification tokens.
  await db.emailVerificationToken.updateMany({
    where: { userId: user.id, purpose: "verify", usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });

  const { token, tokenHash } = generateToken();
  await db.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash,
      purpose: "verify",
      expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS.emailVerification * 1000),
    },
  });

  const verifyPath = `/verify-email?token=${encodeURIComponent(token)}`;
  const result = await sendEmail(
    verificationEmail({
      to: record.email,
      name: record.name,
      verifyUrl: `${verificationBaseUrl()}${verifyPath}`,
      purpose: "verify",
      expiresInHours: 24,
    }),
    verifyPath,
  );

  if (!result.delivered) {
    log.warn("verification email not delivered", { reason: result.reason });
    if (result.devLink) {
      return {
        status: "success",
        message:
          "Email delivery is not configured on this deployment â€” the link below is the development fallback and was not actually emailed.",
        devLink: result.devLink,
      };
    }
    return {
      status: "success",
      message:
        "Email delivery is not configured on this deployment yet, so the message cannot be sent automatically. Contact the platform operator.",
    };
  }

  return { status: "success", message: `Verification link sent to ${record.email}.` };
}

// ---------------------------------------------------------------------------
// Account deletion (re-authentication + typed confirmation)
// ---------------------------------------------------------------------------

export async function deleteAccountAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=%2Fdashboard%2Fsettings");
  }

  const limit = await rateLimit(`delete-account:${user.id}`, AUTH_RATE_LIMITS.deleteAccount);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = deleteAccountSchema.safeParse({
    password: formData.get("password"),
    confirmText: formData.get("confirmText"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const record = await db.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true, email: true, emailVerified: true },
  });
  if (!record?.passwordHash) {
    return { status: "error", message: "This account has no password set." };
  }
  if (!record.emailVerified) {
    return {
      status: "error",
      message:
        "Verify your email address first â€” account deletion is a sensitive action and needs a verified account.",
    };
  }

  const valid = await verifyPassword(parsed.data.password, record.passwordHash);
  if (!valid) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: { password: ["Password is incorrect"] },
    };
  }

  // Audit entry is written BEFORE deletion (actorId has no FK and survives).
  await writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "account.deleted",
    targetType: "user",
    targetId: user.id,
    metadata: { selfService: true },
  });

  await db.user.delete({ where: { id: user.id } });
  log.info("account deleted by owner", { userId: user.id });

  await signOut({ redirectTo: "/" });
  return { status: "idle" };
}

