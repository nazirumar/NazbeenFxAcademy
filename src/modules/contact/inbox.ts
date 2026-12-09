/**
 * Contact-inbox resolution and the honest success copy for the contact form.
 *
 * The inbox is never guessed from the sender identity (`EMAIL_FROM` is the
 * academy's own "from" address - sending to it would deliver nowhere). It comes
 * from `CONTACT_INBOX_EMAIL`, then the platform's support address setting, and
 * only when the candidate is a real, routable address: RFC 2606 placeholder
 * domains (`*.example`, `example.com`) are skipped rather than silently
 * pretending messages are delivered.
 */
import { z } from "zod";

const addressShape = z.string().trim().email();

const PLACEHOLDER_DOMAINS = new Set(["example.com", "example.net", "example.org", "localhost"]);

export function isRoutableInbox(value: string | null | undefined): value is string {
  const trimmed = value?.trim();
  if (!trimmed || !addressShape.safeParse(trimmed).success) return false;
  const domain = trimmed.split("@")[1]?.toLowerCase() ?? "";
  if (!domain) return false;
  if (PLACEHOLDER_DOMAINS.has(domain)) return false;
  if (domain.endsWith(".example") || domain.endsWith(".invalid") || domain.endsWith(".test")) {
    return false;
  }
  return true;
}

/** First usable candidate wins; `null` means "store only, no email alert". */
export function resolveContactInbox(
  candidates: ReadonlyArray<string | null | undefined>,
): string | null {
  for (const candidate of candidates) {
    if (isRoutableInbox(candidate)) return candidate.trim();
  }
  return null;
}

export type ContactDeliveryOutcome = "delivered" | "failed" | "not_configured";

/**
 * Reply for honeypot submissions: success-shaped so a bot learns nothing, but
 * deliberately makes no claim about storage (nothing is stored).
 */
export const CONTACT_HONEYPOT_ACKNOWLEDGEMENT = "Thanks for your message.";

/**
 * Success copy is derived from what actually happened. A stored message is
 * always true at this point; only the notification claim varies.
 */
export function contactSuccessMessage(outcome: ContactDeliveryOutcome): string {
  switch (outcome) {
    case "delivered":
      return "Your message was saved to the academy inbox and the operator was notified by email. We reply to the address you entered.";
    case "failed":
      return "Your message was saved to the academy inbox. The email notification could not be sent, so the operator will see it the next time the inbox is checked.";
    case "not_configured":
      return "Your message was saved to the academy inbox. Email alerts are not configured on this deployment, so it will be read in the admin inbox.";
  }
}
