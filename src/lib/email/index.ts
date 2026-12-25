import "server-only";
import nodemailer from "nodemailer";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Email delivery (transactional templates over the provider interface).
 *
 * SMTP (e.g. Gmail with an app password) is used when SMTP_HOST/USER/PASS are
 * configured. Otherwise Resend is used when RESEND_API_KEY is configured. Mail
 * is sent server-side only - credentials never reach the browser. Without a
 * configured transport the no-op provider logs intent instead of pretending a
 * message was delivered.
 *
 * Development-safe fallback: when delivery is NOT configured and the app is
 * NOT running in production, the caller may attach the action link
 * (`devLink`) to the result so the UI can show it honestly - it is labelled
 * as a development fallback everywhere it appears. In production the link is
 * never returned to the client; the response says delivery is not configured.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Optional Reply-To (e.g. a contact-form submitter's address). */
  replyTo?: string;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: "noop" | "resend" | "smtp";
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
    this.log.warn("email transport not configured - message not delivered", {
      to: email.to,
      subject: email.subject,
      provider: "noop",
    });
    return {
      delivered: false,
      provider: "noop",
      reason: "Email transport not configured (set SMTP_* or RESEND_API_KEY)",
    };
  }
}

/**
 * SMTP transport (Gmail app password, or any SMTP server). Credentials stay
 * server-side. Errors are reported honestly and never swallowed.
 */
class SmtpEmailProvider implements EmailProvider {
  private readonly log = logger.child("email");
  private readonly transporter: nodemailer.Transporter;
  private readonly from: string;

  constructor(config: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  }) {
    this.from = config.from;
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.pass },
    });
  }

  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to: email.to,
        subject: email.subject,
        text: email.text,
        ...(email.html ? { html: email.html } : {}),
        ...(email.replyTo ? { replyTo: email.replyTo } : {}),
      });
      if (!info.messageId) {
        this.log.error("email delivery failed", { to: email.to, reason: "SMTP returned no message id" });
        return { delivered: false, provider: "smtp", reason: "SMTP returned no message id" };
      }
      return { delivered: true, provider: "smtp" };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "SMTP send failed";
      this.log.error("email provider request failed", { to: email.to, error: reason });
      return { delivered: false, provider: "smtp", reason: "Email provider request failed" };
    }
  }
}

/**
 * Resend transport. Errors are reported honestly in the result and logged -
 * they are never swallowed and never reported as delivered.
 */
class ResendEmailProvider implements EmailProvider {
  private readonly log = logger.child("email");
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    const from = env.EMAIL_FROM ?? "Nazbeen Academy <no-reply@nazbeen.academy>";
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [email.to],
          subject: email.subject,
          text: email.text,
          ...(email.html ? { html: email.html } : {}),
          ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        id?: string;
        message?: string;
      } | null;
      if (!response.ok || !payload?.id) {
        const reason = payload?.message ?? `Resend responded ${response.status}`;
        this.log.error("email delivery failed", {
          to: email.to,
          status: response.status,
          reason,
        });
        return { delivered: false, provider: "resend", reason };
      }
      return { delivered: true, provider: "resend" };
    } catch (error) {
      this.log.error("email provider request failed", {
        to: email.to,
        error: error instanceof Error ? error.message : String(error),
      });
      return { delivered: false, provider: "resend", reason: "Email provider request failed" };
    }
  }
}

function smtpConfigured(): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function createEmailProvider(): EmailProvider {
  if (smtpConfigured()) {
    const host = env.SMTP_HOST as string;
    const port = env.SMTP_PORT ?? 465;
    const secure = env.SMTP_SECURE ?? port === 465;
    return new SmtpEmailProvider({
      host,
      port,
      secure,
      user: env.SMTP_USER as string,
      pass: env.SMTP_PASS as string,
      from: env.EMAIL_FROM ?? `Nazbeen Academy <${env.SMTP_USER}>`,
    });
  }
  if (env.RESEND_API_KEY) return new ResendEmailProvider(env.RESEND_API_KEY);
  return new NoOpEmailProvider();
}

export const emailProvider: EmailProvider = createEmailProvider();

/** Whether a real transport is configured - used for honest UI copy. */
export function emailConfigured(): boolean {
  return smtpConfigured() || Boolean(env.RESEND_API_KEY);
}

/**
 * Sends a transactional email through the provider. `devLink` (e.g. the
 * password-reset URL) is echoed back ONLY when delivery is unavailable and
 * the environment is non-production.
 */
export async function sendEmail(
  email: OutgoingEmail,
  devLink?: string,
  meta?: { eventKey?: string; userId?: string | null; templateKey?: string | null; idempotencyKey?: string; log?: boolean },
): Promise<EmailSendResult> {
  const result = await emailProvider.send(email);
  if (meta?.log !== false) {
    const { recordOutgoingEmail } = await import("@/modules/communications/email-log");
    await recordOutgoingEmail(email, result, meta);
  }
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
    text: `${args.name ? `Hi ${args.name},\n\n` : ""}A password reset was requested for your Nazbeen Academy account.\n\n${args.resetUrl}\n\nThis link expires in ${args.expiresInMinutes} minutes and can be used once. Using it signs you out everywhere.\n\nIf you did not request a reset, your password is still valid - you can ignore this email.`,
  };
}

export interface WeeklyDigestEmailArgs {
  to: string;
  name?: string | null;
  /** One-line real summary, e.g. "3 lessons completed / 90 min studied". */
  summary: string;
  dashboardUrl: string;
  preferencesUrl: string;
}

/**
 * Weekly progress digest. Every number in `summary` comes from rows recorded
 * in the last seven days; the template never estimates, ranks or compares
 * members. Plain text keeps it readable in every client and avoids tracking
 * pixels.
 */
export function weeklyDigestEmail(args: WeeklyDigestEmailArgs): OutgoingEmail {
  return {
    to: args.to,
    subject: "Your week at Nazbeen Academy",
    text: [
      args.name ? `Hi ${args.name},` : "Hi,",
      "",
      args.summary,
      "",
      `Open your dashboard: ${args.dashboardUrl}`,
      "",
      `You receive this because email notifications are on for your account. Turn them off any time: ${args.preferencesUrl}`,
      "",
      "Nazbeen Academy provides education only - nothing here is financial advice and trading carries a high risk of loss.",
    ].join("\n"),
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
