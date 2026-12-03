import "server-only";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Email delivery (transactional templates over the provider interface).
 *
 * The no-op provider logs intent instead of pretending a message was
 * delivered. When RESEND_API_KEY is configured a Resend-backed transport can
 * plug in behind `EmailProvider` without touching call sites.
 *
 * Development-safe fallback: when delivery is NOT configured and the app is
 * NOT running in production, the caller may attach the action link
 * (`devLink`) to the result so the UI can show it honestly — it is labelled
 * as a development fallback everywhere it appears. In production the link is
 * never returned to the client; the response says delivery is not configured.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: "noop" | "resend";
  /** Only set in non-production when the transport is a no-op. */
  devLink?: string;
  reason?: string;
}

export interface EmailProvider {
  send(email: OutgoingEmail): Promise<EmailSendResult>;
}

class NoOpEmailProvider implements EmailProvider {
  private readonly log = logger.child("email");

  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    this.log.warn("email transport not configured — message not delivered", {
      to: email.to,
      subject: email.subject,
      provider: "noop",
    });
    return {
      delivered: false,
      provider: "noop",
      reason: env.RESEND_API_KEY
        ? "Resend provider not implemented yet"
        : "RESEND_API_KEY not configured",
    };
  }
}

export const emailProvider: EmailProvider = new NoOpEmailProvider();

/**
 * Sends a transactional email through the provider. `devLink` (e.g. the
 * password-reset URL) is echoed back ONLY when delivery is unavailable and
 * the environment is non-production.
 */
export async function sendEmail(email: OutgoingEmail, devLink?: string): Promise<EmailSendResult> {
  const result = await emailProvider.send(email);
  if (!result.delivered && devLink && env.NODE_ENV !== "production") {
    return { ...result, devLink };
  }
  return result;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export interface VerificationEmailArgs {
  to: string;
  name?: string | null;
  verifyUrl: string;
  /** "verify" confirms signup; "email_change" confirms a new address. */
  purpose: "verify" | "email_change";
  expiresInHours: number;
}

export function verificationEmail(args: VerificationEmailArgs): OutgoingEmail {
  const intro =
    args.purpose === "email_change"
      ? "Use the link below to confirm your new email address for Nazbeen Academy."
      : "Welcome to Nazbeen Academy. Confirm your email address to unlock account features.";
  return {
    to: args.to,
    subject:
      args.purpose === "email_change"
        ? "Confirm your new email address"
        : "Confirm your email address",
    text: `${args.name ? `Hi ${args.name},\n\n` : ""}${intro}\n\n${args.verifyUrl}\n\nThis link expires in ${args.expiresInHours} hours and can be used once.\n\nIf you did not request this, you can ignore this email.`,
  };
}

export interface PasswordResetEmailArgs {
  to: string;
  name?: string | null;
  resetUrl: string;
  expiresInMinutes: number;
}

export function passwordResetEmail(args: PasswordResetEmailArgs): OutgoingEmail {
  return {
    to: args.to,
    subject: "Reset your password",
    text: `${args.name ? `Hi ${args.name},\n\n` : ""}A password reset was requested for your Nazbeen Academy account.\n\n${args.resetUrl}\n\nThis link expires in ${args.expiresInMinutes} minutes and can be used once. Using it signs you out everywhere.\n\nIf you did not request a reset, your password is still valid — you can ignore this email.`,
  };
}

export interface SecurityAlertEmailArgs {
  to: string;
  event: string;
  detail: string;
}

export function securityAlertEmail(args: SecurityAlertEmailArgs): OutgoingEmail {
  return {
    to: args.to,
    subject: "Security update on your account",
    text: `${args.event}.\n\n${args.detail}\n\nIf this wasn't you, reset your password immediately from the login page.`,
  };
}
