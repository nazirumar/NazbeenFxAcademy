import "server-only";
import { sendEmail } from "@/lib/email";
import type { OutgoingEmail } from "@/lib/email";
import type { TemplateValues } from "./templates";
import { sendTemplatedEmail, type TemplatedEmailOutcome } from "./service";

/**
 * Event registry (Phase 20 F3). Declares which events are transactional
 * (never opt-out) versus optional (consent-gated), and their managed template.
 * Existing hardcoded senders remain supported via `fallback`, so enabling a
 * template never breaks delivery when no DB template is active.
 */

export interface CommunicationEventConfig {
  templateKey: string;
  category: "transactional" | "billing" | "announcement" | "newsletter" | "live";
  optional: boolean;
  description: string;
}

export const COMMUNICATION_EVENTS = {
  "auth.email_verification": {
    templateKey: "auth.email_verification",
    category: "transactional",
    optional: false,
    description: "Signup / email-change verification link.",
  },
  "auth.password_reset": {
    templateKey: "auth.password_reset",
    category: "transactional",
    optional: false,
    description: "Password reset link.",
  },
  "auth.security_alert": {
    templateKey: "auth.security_alert",
    category: "transactional",
    optional: false,
    description: "Security / 2FA change alerts.",
  },
  "billing.payment_verified": {
    templateKey: "billing.payment_verified",
    category: "billing",
    optional: false,
    description: "Only after server-side provider verification.",
  },
  "dashboard.weekly_digest": {
    templateKey: "dashboard.weekly_digest",
    category: "newsletter",
    optional: true,
    description: "Optional weekly progress summary.",
  },
  "announcement.general": {
    templateKey: "announcement.general",
    category: "announcement",
    optional: true,
    description: "Admin announcements (consent-gated).",
  },
} as const satisfies Record<string, CommunicationEventConfig>;

export type CommunicationEventKey = keyof typeof COMMUNICATION_EVENTS;

export async function sendEventEmail(input: {
  eventKey: CommunicationEventKey;
  to: string;
  userId?: string | null;
  variables: TemplateValues;
  idempotencyKey?: string;
  fallback: OutgoingEmail;
}): Promise<TemplatedEmailOutcome | { delivered: boolean; skipped: boolean; provider: string; reason?: string }> {
  const config = COMMUNICATION_EVENTS[input.eventKey];
  const outcome = await sendTemplatedEmail({
    eventKey: input.eventKey,
    templateKey: config.templateKey,
    to: input.to,
    userId: input.userId,
    variables: input.variables,
    idempotencyKey: input.idempotencyKey,
    optionalCategory: config.optional ? config.category : null,
  });
  if (!outcome.skipped || outcome.reason !== "template_unavailable") return outcome;
  const result = await sendEmail(input.fallback, undefined, {
    eventKey: input.eventKey,
    userId: input.userId ?? null,
  });
  return { delivered: result.delivered, skipped: false, provider: result.provider, reason: result.reason };
}
