"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { emailProvider } from "@/lib/email";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { SITE } from "@/config/site";
import { contactSchema } from "./schemas";

const log = logger.child("contact");

/** Contact submissions: 10 per 15 minutes per client IP — generous for
 * real humans (retries, follow-ups) while capping scripted abuse. */
const CONTACT_RATE_LIMIT = { limit: 10, windowMs: 15 * 60_000 } as const;

export type ContactState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | { status: "error"; message: string; fieldErrors?: Record<string, string[]> };

function zodFieldErrors(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}

export async function submitContactAction(
  _prevState: ContactState,
  formData: FormData,
): Promise<ContactState> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";

  const limit = rateLimit(`contact:${ip}`, CONTACT_RATE_LIMIT);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many messages sent. Please try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  const parsed = contactSchema.safeParse({
    // Coalesce missing fields to "" so Zod returns the friendly
    // field-specific messages (e.g. "Email is required").
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    subject: formData.get("subject") ?? "",
    message: formData.get("message") ?? "",
    // Honeypot: hidden field. Real users send nothing; bots send text.
    company: formData.get("company") ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const { name, email, subject, message } = parsed.data;

  // Spam protection foundation (1/2): a filled honeypot means a bot —
  // respond identically to success so bots learn nothing, and drop it.
  if (formData.get("company")) {
    log.warn("contact honeypot triggered — submission dropped", { ip });
    return {
      status: "success",
      message: "Thanks — your message was received and recorded.",
    };
  }

  const result = await emailProvider.send({
    to: env.EMAIL_FROM ?? "operator@nazbeen.academy",
    subject: `[Contact] ${subject} — ${name}`,
    text: [
      `New contact form submission on ${SITE.name}:`,
      "",
      `From: ${name} <${email}>`,
      `Subject: ${subject}`,
      "",
      message,
    ].join("\n"),
  });

  log.info("contact message recorded", { delivered: result.delivered, provider: result.provider });

  // Spam protection foundation (2/2): rate limited above; honeypot above;
  // server-side validation everywhere. A shared blocklist/Redis-backed
  // limiter arrives with the hardening phase.
  return {
    status: "success",
    message: result.delivered
      ? "Your message was sent. We reply to serious inquiries by email."
      : "Your message has been received and recorded. Email delivery is not configured on this deployment, so it is stored in the server log for the operator — nothing was discarded.",
  };
}
