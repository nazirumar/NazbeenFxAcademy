import "server-only";
import { sendEmail } from "@/lib/email";
import { logger } from "@/lib/logger";

/**
 * Billing transactional emails. The transport is honest: when no email
 * provider is configured, sendEmail reports `delivered: false` with the noop
 * provider — we never pretend an email was delivered. No card data or secrets
 * ever appear in email bodies.
 */
export async function sendBillingEmail(params: {
  to: string;
  subject: string;
  text: string;
}): Promise<{ delivered: boolean; provider: string }> {
  const result = await sendEmail({ to: params.to, subject: params.subject, text: params.text });
  if (!result.delivered) {
    logger.warn("billing email not delivered", { to: params.to, provider: result.provider, reason: result.reason });
  }
  return { delivered: result.delivered, provider: result.provider };
}
