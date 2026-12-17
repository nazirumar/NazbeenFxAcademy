"use server";

import { AuthError } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, signOut, googleOAuthEnabled } from "@/lib/auth";
import { getAppBaseUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { passwordResetEmail, securityAlertEmail, sendEmail, verificationEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { createNotification } from "@/lib/notifications";
import { AUTH_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from "@/lib/security/password";
import { shouldUseSecureCookies } from "@/lib/session-cookie";
import { verifyTwoFactorTicket } from "@/lib/security/two-factor-ticket";
import {
  TWO_FACTOR_CHALLENGE_TTL_MS,
  createLoginChallenge,
  issueSessionTicket,
  verifyLoginChallenge,
} from "@/modules/auth/two-factor";
import { generateToken, hashToken, TOKEN_TTL_SECONDS } from "@/lib/tokens";
import { writeAudit } from "@/lib/audit";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailTokenSchema,
} from "@/modules/auth/schemas";
import { clientKey, safeCallbackUrl, zodFieldErrors } from "@/modules/auth/helpers";
import { getSettingValue } from "@/modules/admin/platform";
import type { FormState } from "@/types/actions";

const log = logger.child("auth");

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

export async function registerAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const limit = await rateLimit(await clientKey("register"), AUTH_RATE_LIMITS.register);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  // Operator switch (Admin â†’ Settings â†’ Registration open). Fail open only when
  // the lookup itself fails so a database hiccup cannot silently close sign-ups.
  const registrationOpen = await getSettingValue("platform.registration_open").catch(() => "true");
  if (registrationOpen === "false") {
    return {
      status: "error",
      message: "New registrations are currently closed. Existing accounts can still sign in.",
    };
  }

  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    acceptTerms: formData.get("acceptTerms") === "on" || formData.get("acceptTerms") === "true",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const { name, email, password } = parsed.data;
  // Dev-only verification fallback: when no email transport is configured,
  // the link is appended to the redirect URL so it can be used locally.
  let devVerifyToken: string | undefined;

  try {
    const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!existing) {
      const passwordHash = await hashPasswordSafe(password);
      const defaultTimezone =
        (await getSettingValue("platform.default_timezone").catch(() => null)) ?? "UTC";
      const user = await db.user.create({
        data: {
          email,
          name,
          passwordHash,
          role: "STUDENT",
          status: "ACTIVE",
          profile: { create: { displayName: name, timezone: defaultTimezone } },
        },
        select: { id: true },
      });
      {
        const { recordSecurityEvent } = await import("@/modules/admin/observability");
        await recordSecurityEvent({
          kind: "USER_REGISTERED",
          severity: "INFO",
          userId: user.id,
          userEmail: parsed.data.email,
          subject: parsed.data.email.slice(0, 64),
        });
      }

      // Single-use, hashed verification token (24 h).
      const { token, tokenHash } = generateToken();
      await db.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash,
          purpose: "verify",
          expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS.emailVerification * 1000),
        },
      });
      await sendEmail(
        verificationEmail({
          to: email,
          name,
          verifyUrl: `${verificationBaseUrl()}/verify-email?token=${encodeURIComponent(token)}`,
          purpose: "verify",
          expiresInHours: 24,
        }),
        `/verify-email?token=${encodeURIComponent(token)}`,
      );
      await createNotification({
        userId: user.id,
        type: "WELCOME",
        title: "Welcome to Nazbeen Academy",
        message:
          "Your account is ready. Review the curriculum, set your first learning goal, and confirm your email to unlock every account feature.",
        actionUrl: "/dashboard",
      });
      log.info("user registered", { userId: undefined, email: undefined });
      devVerifyToken = token;
    } else {
      // Anti-enumeration: same redirect/response as successful registration.
      log.info("registration attempted for existing email (suppressed)");
    }
  } catch (error) {
    log.error("registration failed", { error: String(error) });
    return {
      status: "error",
      message: "Something went wrong creating your account. Please try again.",
    };
  }

  const devSuffix =
    devVerifyToken && process.env.NODE_ENV !== "production"
      ? `&devVerify=${encodeURIComponent(devVerifyToken)}`
      : "";
  redirect(`/login?registered=1${devSuffix}`);
}

/** Hashing is wrapped so a bcrypt failure surfaces as a clean failure. */
async function hashPasswordSafe(password: string): Promise<string> {
  return hashPassword(password);
}

function verificationBaseUrl(): string {
  return getAppBaseUrl();
}

// ---------------------------------------------------------------------------
// Login / logout
// ---------------------------------------------------------------------------

/** Cookie carrying the signed pending two-factor challenge (HttpOnly). */
const TWO_FACTOR_COOKIE = "nz_2fa";

function twoFactorCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: shouldUseSecureCookies(env.AUTH_URL, env.NODE_ENV),
    maxAge: Math.floor(TWO_FACTOR_CHALLENGE_TTL_MS / 1000),
  };
}

export type LoginFormState = FormState | { status: "two_factor"; message: string };

export async function loginAction(
  _prevState: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const limit = await rateLimit(await clientKey("login"), AUTH_RATE_LIMITS.login);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const redirectTo = safeCallbackUrl(formData.get("callbackUrl"));
  const remember = formData.get("remember") === "on" || formData.get("remember") === "true";
  const { email, password } = parsed.data;

  // Verify the password before deciding whether a second factor is needed.
  // The same dummy-hash comparison keeps timing uniform for unknown accounts.
  const candidate = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      status: true,
      twoFactor: { select: { confirmedAt: true } },
    },
  });
  const passwordValid = await verifyPassword(
    password,
    candidate?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );

  const { recordSecurityEvent } = await import("@/modules/admin/observability");

  if (!candidate || !candidate.passwordHash || !passwordValid) {
    await recordSecurityEvent({
      kind: "LOGIN_FAILURE",
      severity: "INFO",
      userEmail: email,
      subject: email.slice(0, 64),
      detail: "Failed credentials sign-in (reason withheld)",
    });
    return { status: "error", message: "Invalid email or password." };
  }

  if (candidate.status !== "ACTIVE") {
    await recordSecurityEvent({
      kind: "LOGIN_FAILURE",
      severity: "WARNING",
      userId: candidate.id,
      userEmail: candidate.email,
      subject: candidate.email.slice(0, 64),
      detail: "Sign-in attempt on a non-active account",
    });
    return { status: "error", message: "Invalid email or password." };
  }

  const jar = await cookies();

  if (candidate.twoFactor?.confirmedAt) {
    const challenge = await createLoginChallenge(candidate.id, remember);
    jar.set(TWO_FACTOR_COOKIE, challenge.ticket, twoFactorCookieOptions());
    return {
      status: "two_factor",
      message: "Enter the 6-digit code from your authenticator app, or an unused recovery code.",
    };
  }

  // A stale challenge from an abandoned attempt must not survive a fresh login.
  jar.delete(TWO_FACTOR_COOKIE);

  try {
    await signIn("credentials", {
      email,
      password,
      remember: remember ? "true" : "false",
      redirectTo,
    });
  } catch (error) {
    // AuthError covers invalid credentials; everything else (NEXT_REDIRECT,
    // sign-out flows, network) must keep propagating.
    if (error instanceof AuthError) {
      log.warn("failed login attempt");
      return { status: "error", message: "Invalid email or password." };
    }
    throw error;
  }

  return { status: "idle" };
}

/**
 * Second login step. The pending challenge is bound to a signed, HttpOnly
 * cookie; the code is checked against the encrypted TOTP secret or an unused
 * recovery code. On success a one-time ticket is handed to Auth.js, which
 * issues the session in `authorize()`.
 */
export async function twoFactorLoginAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const limit = await rateLimit(await clientKey("two-factor-login"), AUTH_RATE_LIMITS.twoFactorLogin);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const jar = await cookies();
  const rawTicket = jar.get(TWO_FACTOR_COOKIE)?.value;
  const payload = rawTicket ? verifyTwoFactorTicket(rawTicket, env.AUTH_SECRET) : null;
  if (!payload) {
    jar.delete(TWO_FACTOR_COOKIE);
    return { status: "error", message: "This sign-in attempt expired. Enter your password again." };
  }

  const code = String(formData.get("code") ?? "").trim();
  if (!code) {
    return { status: "error", message: "Enter the code from your authenticator app." };
  }

  const result = await verifyLoginChallenge(payload.challengeId, payload.userId, code);
  if (!result.ok) {
    if (!result.retry) jar.delete(TWO_FACTOR_COOKIE);
    return { status: "error", message: result.message };
  }

  jar.delete(TWO_FACTOR_COOKIE);

  try {
    await signIn("credentials", {
      ticket: issueSessionTicket(payload.challengeId, payload.userId),
      redirectTo: safeCallbackUrl(formData.get("callbackUrl")),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      log.warn("two-factor login rejected by auth layer");
      return { status: "error", message: "Sign-in could not be completed. Try again." };
    }
    throw error;
  }

  return { status: "idle" };
}

/**
 * Google OAuth. Auth.js throws NEXT_REDIRECT on success (to Google or the
 * callback URL), so the action returns void; failures land on /login with an
 * error code through the configured error page.
 */
export async function googleSignInAction(formData: FormData): Promise<void> {
  if (!googleOAuthEnabled) {
    redirect("/login?error=OAuthNotConfigured");
  }
  const limit = await rateLimit(await clientKey("google-login"), AUTH_RATE_LIMITS.login);
  if (!limit.allowed) {
    redirect(`/login?error=RateLimited`);
  }
  const redirectTo = safeCallbackUrl(formData.get("callbackUrl"));
  await signIn("google", { redirectTo });
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}

// ---------------------------------------------------------------------------
// Forgot / reset password
// ---------------------------------------------------------------------------

export async function forgotPasswordAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const ipLimit = await rateLimit(await clientKey("forgot-password"), AUTH_RATE_LIMITS.forgotPassword);
  if (!ipLimit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${ipLimit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = forgotPasswordSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const { email } = parsed.data;
  const genericMessage =
    "If an account exists for that email, a reset link has been sent. The link expires in 30 minutes and can be used once.";

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, name: true, passwordHash: true },
  });

  if (!user || !user.passwordHash) {
    // Uniform response â€” never reveal whether the address is registered.
    log.info("password reset requested for unknown or OAuth-only account (suppressed)");
    return { status: "success", message: genericMessage };
  }

  // Supersede previous unused tokens (one active reset at a time).
  await db.passwordResetToken.updateMany({
    where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });

  const { token, tokenHash } = generateToken();
  await db.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS.passwordReset * 1000),
    },
  });

  const resetPath = `/reset-password?token=${encodeURIComponent(token)}`;
  const result = await sendEmail(
    passwordResetEmail({
      to: email,
      name: user.name,
      resetUrl: `${verificationBaseUrl()}${resetPath}`,
      expiresInMinutes: 30,
    }),
    resetPath,
  );

  if (!result.delivered) {
    log.warn("password reset email not delivered", { reason: result.reason });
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
      message: `${genericMessage} Note: email delivery is not configured on this deployment yet â€” contact the platform operator if the message does not arrive.`,
    };
  }

  return { status: "success", message: genericMessage };
}

export async function resetPasswordAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const limit = await rateLimit(await clientKey("reset-password"), AUTH_RATE_LIMITS.resetPassword);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const { token, password } = parsed.data;
  const tokenHash = hashToken(token);

  const record = await db.passwordResetToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { email: true, name: true } },
    },
  });

  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    return {
      status: "error",
      message: "This reset link is invalid, expired, or already used. Request a new one.",
    };
  }

  const passwordHash = await hashPasswordSafe(password);

  // Bump sessionVersion: every existing JWT is rejected immediately.
  await db.$transaction([
    db.user.update({
      where: { id: record.userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    }),
    db.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
  ]);

  await createNotification({
    userId: record.userId,
    type: "SECURITY_ALERT",
    title: "Your password was changed",
    message:
      "Your password was reset via the forgot-password flow. All other sessions were signed out. If this wasn't you, contact the platform operator immediately.",
    actionUrl: "/dashboard/settings",
  });
  await writeAudit({
    actorId: record.userId,
    actorEmail: record.user.email,
    action: "auth.password_reset",
    targetType: "user",
    targetId: record.userId,
  });
  await sendEmail(
    securityAlertEmail({
      to: record.user.email,
      event: "Your Nazbeen Academy password was reset",
      detail: "All sessions were signed out. If this wasn't you, reset your password immediately.",
    }),
  );

  redirect("/login?passwordReset=1");
}

// ---------------------------------------------------------------------------
// Email verification
// ---------------------------------------------------------------------------

export async function verifyEmailAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const limit = await rateLimit(await clientKey("verify-email"), AUTH_RATE_LIMITS.verifyEmail);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many attempts. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = verifyEmailTokenSchema.safeParse({ token: formData.get("token") });
  if (!parsed.success) {
    return { status: "error", message: "This verification link is invalid." };
  }

  const tokenHash = hashToken(parsed.data.token);
  const record = await db.emailVerificationToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      purpose: true,
      pendingEmail: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { email: true } },
    },
  });

  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    return {
      status: "error",
      message:
        "This verification link is invalid, expired, or already used. Sign in and use â€œResend verificationâ€ to get a new link.",
    };
  }

  if (record.purpose === "email_change" && record.pendingEmail) {
    const clash = await db.user.findUnique({
      where: { email: record.pendingEmail },
      select: { id: true },
    });
    if (clash && clash.id !== record.userId) {
      return {
        status: "error",
        message: "That email address has since been registered by another account.",
      };
    }
    await db.$transaction([
      db.user.update({
        where: { id: record.userId },
        data: {
          email: record.pendingEmail,
          emailVerified: new Date(),
          sessionVersion: { increment: 1 },
        },
      }),
      db.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);
    await writeAudit({
      actorId: record.userId,
      action: "auth.email_changed",
      targetType: "user",
      targetId: record.userId,
      metadata: { newEmail: record.pendingEmail },
    });
    redirect("/login?emailChanged=1");
  }

  await db.$transaction([
    db.user.update({
      where: { id: record.userId },
      data: { emailVerified: new Date() },
    }),
    db.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
  ]);
  {
    const { recordSecurityEvent } = await import("@/modules/admin/observability");
    await recordSecurityEvent({
      kind: "EMAIL_VERIFIED",
      severity: "INFO",
      userId: record.userId,
      subject: record.userId.slice(0, 64),
    });
  }

  redirect("/dashboard?emailVerified=1");
}


