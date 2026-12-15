"use server";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { getAppBaseUrl } from "@/lib/app-url";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { contactMessageAlert, sendSuperuserMessage } from "@/lib/telegram";
import { SITE } from "@/config/site";
import { getSettingValue } from "@/modules/admin/platform";
import {
  CONTACT_HONEYPOT_ACKNOWLEDGEMENT,
  contactSuccessMessage,
  resolveContactInbox,
} from "./inbox";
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

/** Hashes the client IP so abuse patterns stay traceable without storing PII. */
function hashIp(ip: string): string | null {
  if (!ip || ip === "unknown") return null;
  return createHmac("sha256", env.AUTH_SECRET).update(ip).digest("hex").slice(0, 32);
}

export async function submitContactAction(
  _prevState: ContactState,
  formData: FormData,
): Promise<ContactState> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";
  const userAgent = headerList.get("user-agent")?.slice(0, 500) ?? null;

  const limit = await rateLimit(`contact:${ip}`, CONTACT_RATE_LIMIT);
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

  // Honeypot: a filled field means a bot. Respond success-shaped so bots learn
  // nothing, and drop the message without storing it.
  if (formData.get("company")) {
    log.warn("contact honeypot triggered — submission dropped", { ip });
    return { status: "success", message: CONTACT_HONEYPOT_ACKNOWLEDGEMENT };
  }

  // Persist first: the message must survive a missing or failing email
  // transport, so nothing a visitor writes is ever lost.
  let storedId: string;
  try {
    const stored = await db.contactMessage.create({
      data: {
        name,
        email,
        subject,
        message,
        ipHash: hashIp(ip),
        userAgent,
      },
      select: { id: true },
    });
    storedId = stored.id;
  } catch (error) {
    log.error("failed to persist contact message", {
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    });
    return {
      status: "error",
      message:
        "Your message could not be saved right now, so it was not sent. Please try again in a moment.",
    };
  }

  // Owner alert over Telegram. Independent of the email transport: failures
  // are logged by the Telegram module and never affect the visitor's result.
  await sendSuperuserMessage(
    contactMessageAlert({
      name,
      subject,
      inboxUrl: `${getAppBaseUrl()}/admin/messages`,
    }),
  );

  // Notify the operator at a real, routable inbox. `EMAIL_FROM` is the sender
  // identity and must never be used as the recipient.
  const [contactEmailSetting, supportEmailSetting] = await Promise.all([
    getSettingValue("platform.contact_email").catch(() => null),
    getSettingValue("platform.support_email").catch(() => null),
  ]);
  const inbox = resolveContactInbox([env.CONTACT_INBOX_EMAIL, contactEmailSetting, supportEmailSetting]);

  if (!inbox) {
    log.warn("contact message stored without email alert (no routable inbox configured)", {
      contactMessageId: storedId,
    });
    await db.contactMessage
      .update({
        where: { id: storedId },
        data: { emailStatus: "not_configured" },
      })
      .catch(() => undefined);
    return { status: "success", message: contactSuccessMessage("not_configured") };
  }

  const result = await sendEmail({
    to: inbox,
    replyTo: email,
    subject: `[Contact] ${subject} — ${name}`,
    text: [
      `New contact form submission on ${SITE.name}:`,
      "",
      `From: ${name} <${email}>`,
      `Subject: ${subject}`,
      `Received: ${new Date().toISOString()}`,
      `Inbox reference: ${storedId}`,
      "",
      message,
      "",
      "— Reply to this email to answer the visitor directly.",
    ].join("\n"),
  });

  const outcome = result.delivered ? "delivered" : "failed";
  await db.contactMessage
    .update({
      where: { id: storedId },
      data: {
        emailStatus: outcome,
        emailReason: result.delivered
          ? null
          : (result.reason ?? "Email provider rejected the message"),
      },
    })
    .catch((error) => {
      log.warn("contact message stored but delivery state was not updated", {
        contactMessageId: storedId,
        reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      });
    });

  log.info("contact message recorded", {
    contactMessageId: storedId,
    delivered: result.delivered,
    provider: result.provider,
  });

  return { status: "success", message: contactSuccessMessage(outcome) };
}
