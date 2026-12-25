import "server-only";
import { createHash, randomUUID } from "crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { EmailSendResult, OutgoingEmail } from "@/lib/email";

const log = logger.child("communications:email-log");

/** Best-effort classification of existing hardcoded transactional emails. */
export function inferEventKey(email: OutgoingEmail): string {
  const subject = email.subject.toLowerCase();
  if (subject.includes("confirm your email") || subject.includes("confirm your new email")) return "auth.email_verification";
  if (subject.includes("reset your password")) return "auth.password_reset";
  if (subject.includes("security update on your account")) return "auth.security_alert";
  if (subject.includes("your week at nazbeen academy")) return "dashboard.weekly_digest";
  if (subject.startsWith("[contact]")) return "contact.submission";
  if (subject.includes("test email")) return "admin.test_email";
  if (subject.includes("renews soon") || subject.includes("ends soon") || subject.includes("access ended")) return "billing.subscription_maintenance";
  if (subject.toLowerCase().includes("reminder")) return "live.reminder";
  if (subject.toLowerCase().includes("recording")) return "live.recording";
  return "email.unclassified";
}

export interface OutgoingEmailLogMeta {
  eventKey?: string;
  userId?: string | null;
  templateKey?: string | null;
  idempotencyKey?: string;
}

/**
 * Best-effort durable log for every outgoing email. Never throws into the
 * caller and never stores message bodies, tokens, or credentials — only the
 * subject, recipient, event key, provider and status.
 */
export async function recordOutgoingEmail(
  email: OutgoingEmail,
  result: EmailSendResult,
  meta: OutgoingEmailLogMeta = {},
): Promise<void> {
  try {
    const eventKey = meta.eventKey ?? inferEventKey(email);
    const idempotencyKey =
      meta.idempotencyKey ??
      createHash("sha256")
        .update(`${eventKey}|${email.to}|${email.subject}|${randomUUID()}`)
        .digest("hex");
    await db.emailMessageLog.create({
      data: {
        idempotencyKey,
        eventKey: meta.eventKey ?? inferEventKey(email),
        templateKey: meta.templateKey ?? null,
        userId: meta.userId ?? null,
        toEmail: email.to,
        subject: email.subject,
        status: result.delivered ? "SENT" : "FAILED",
        provider: result.provider,
        error: result.delivered ? null : (result.reason ?? "delivery_failed"),
        attempts: 1,
        sentAt: result.delivered ? new Date() : null,
        lastAttemptAt: new Date(),
      },
    });
  } catch (error) {
    log.warn("outgoing email log failed", { error: String(error), eventKey: meta.eventKey });
  }
}
