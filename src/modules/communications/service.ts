import "server-only";
import { createHash } from "crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { sendEmail, emailConfigured } from "@/lib/email";
import { writeAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { hasPermission } from "@/modules/auth/roles";
import { env } from "@/lib/env";
import { createUnsubscribeToken } from "./unsubscribe-token";
import type { SessionUser } from "@/types/auth";
import {
  escapeHtml,
  extractTemplateVariables,
  renderTemplate,
  renderTemplateHtml,
  validateTemplateVariables,
  type TemplateValues,
} from "./templates";

const log = logger.child("communications");

export type CommErrorCode = "VALIDATION" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT";
export type CommDenial = { ok: false; code: CommErrorCode; message: string };
export type CommResult<T> = { ok: true; data: T } | CommDenial;

export const DEFAULT_EMAIL_TEMPLATES = [
  {
    key: "announcement.general",
    name: "General announcement",
    category: "announcement",
    subject: "{{announcementTitle}}",
    textBody: "Hi {{name}},\n\n{{announcementMessage}}\n\n{{actionUrl}}",
    description: "Default optional announcement email.",
    variables: ["name", "announcementTitle", "announcementMessage", "actionUrl"],
  },
  {
    key: "billing.payment_verified",
    name: "Payment verified",
    category: "billing",
    subject: "Payment verified — {{planName}}",
    textBody: "Hi {{name}},\n\nYour payment of {{amount}} for {{planName}} was verified.\n\n{{actionUrl}}",
    description: "Sent only after server-side payment verification.",
    variables: ["name", "planName", "amount", "actionUrl"],
  },
  {
    key: "auth.email_verification",
    name: "Confirm your email address",
    category: "transactional",
    subject: "Confirm your email address",
    textBody: "Hi {{name}},\n\nConfirm your Nazbeen Academy email address: {{actionUrl}}\n\nThis link expires in 24 hours and can be used once. If you did not request this, you can ignore this email.",
    description: "Signup and email-change verification.",
    variables: ["name", "actionUrl"],
  },
  {
    key: "auth.password_reset",
    name: "Reset your password",
    category: "transactional",
    subject: "Reset your password",
    textBody: "Hi {{name}},\n\nA password reset was requested for your Nazbeen Academy account: {{actionUrl}}\n\nThis link expires in 30 minutes and can be used once.",
    description: "Password reset link (sent to the account owner only).",
    variables: ["name", "actionUrl"],
  },
  {
    key: "auth.security_alert",
    name: "Security alert",
    category: "transactional",
    subject: "Security update on your account",
    textBody: "{{summary}}\n\n{{eventDetail}}\n\nIf this wasn't you, reset your password immediately from the login page.",
    description: "Transactional security notification (cannot be opted out).",
    variables: ["summary", "eventDetail"],
  },
  {
    key: "dashboard.weekly_digest",
    name: "Weekly learning digest",
    category: "newsletter",
    subject: "Your week at Nazbeen Academy",
    textBody: "Hi {{name}},\n\n{{summary}}\n\nOpen your dashboard: {{actionUrl}}\n\nYou receive this because email notifications are on for your account. Unsubscribe: {{unsubscribeUrl}}",
    description: "Optional weekly learning summary.",
    variables: ["name", "summary", "actionUrl", "unsubscribeUrl"],
  },
] as const;

export function hashKey(parts: (string | number | null | undefined)[]): string {
  return createHash("sha256").update(parts.map((part) => String(part ?? "")).join("|")).digest("hex");
}

function escapeHtmlAttr(value: string): string {
  return escapeHtml(value);
}

export function buildUnsubscribeUrl(userId: string, category: string): string {
  const target =
    category === "newsletter" || category === "education" ? "educational" : "promotional";
  const token = createUnsubscribeToken(
    { userId, categories: [target, "all"], exp: Date.now() + 90 * 24 * 60 * 60 * 1000 },
    env.AUTH_SECRET,
  );
  const path = `/unsubscribe?token=${encodeURIComponent(token)}`;
  const base =
    env.APP_URL ??
    env.NEXT_PUBLIC_APP_URL ??
    env.NEXT_PUBLIC_SITE_URL ??
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : null);
  return base ? `${base.replace(/\/$/, "")}${path}` : path;
}

export function isOptionalEmailCategory(category: string): boolean {
  return ["announcement", "marketing", "newsletter", "promotion", "community", "course"].includes(category);
}

/** Ensures the baseline templates exist without overwriting admin edits. */
export async function ensureDefaultEmailTemplates(): Promise<void> {
  for (const template of DEFAULT_EMAIL_TEMPLATES) {
    await db.emailTemplate.upsert({
      where: { key: template.key },
      update: {},
      create: {
        key: template.key,
        name: template.name,
        category: template.category,
        subject: template.subject,
        textBody: template.textBody,
        description: template.description,
        variables: template.variables,
        status: "ACTIVE",
        enabled: true,
        system: true,
      },
    });
  }
}

/** Optional emails require an explicit preference. Transactional emails bypass this. */
export async function canSendOptionalEmail(userId: string, category: string): Promise<boolean> {
  const prefs = await db.userPreference.findUnique({ where: { userId } });
  if (!prefs) return false;
  switch (category) {
    case "announcement":
    case "marketing":
    case "promotion":
      return Boolean(prefs.notifyPromotionalEmails);
    case "newsletter":
    case "education":
      return Boolean(prefs.notifyEducationalEmails);
    case "community":
    case "course":
    default:
      return Boolean(prefs.notifyPromotionalEmails);
  }
}

export interface TemplatedEmailInput {
  eventKey: string;
  templateKey: string;
  to: string;
  userId?: string | null;
  variables: TemplateValues;
  /** Stable key for idempotency across retries/webhooks/cron runs. */
  idempotencyKey?: string;
  /** When set, the recipient's optional-email preferences are checked. */
  optionalCategory?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export interface TemplatedEmailOutcome {
  delivered: boolean;
  skipped: boolean;
  provider: string;
  reason?: string;
}

/**
 * Sends one email through the existing transport, with a durable log row and
 * idempotency. "SENT" means the provider accepted the request — never delivered.
 */
export async function sendTemplatedEmail(
  input: TemplatedEmailInput,
): Promise<TemplatedEmailOutcome> {
  await ensureDefaultEmailTemplates();
  const template = await db.emailTemplate.findUnique({ where: { key: input.templateKey } });
  if (!template || !template.enabled || template.status !== "ACTIVE") {
    return { delivered: false, skipped: true, provider: "noop", reason: "template_unavailable" };
  }

  const unsubscribeUrl =
    input.optionalCategory && input.userId
      ? buildUnsubscribeUrl(input.userId, input.optionalCategory)
      : "";
  const values: TemplateValues = { ...input.variables, unsubscribeUrl };
  const subject = renderTemplate(template.subject, values);
  const text = renderTemplate(template.textBody, values);
  const html = renderTemplateHtml(template.htmlBody ?? template.textBody, values);
  const footerText = unsubscribeUrl
    ? `\n\n---\nYou opted into these optional email updates. Manage preferences or unsubscribe: ${unsubscribeUrl}`
    : "";
  const finalText = `${text}${footerText}`;
  const finalHtml = unsubscribeUrl
    ? `${renderTemplateHtml(template.htmlBody ?? template.textBody, values)}<p style="font-size:12px;color:#555">You opted into these optional email updates. <a href="${escapeHtmlAttr(unsubscribeUrl)}">Manage preferences or unsubscribe</a>.</p>`
    : html;
  const idempotencyKey =
    input.idempotencyKey ?? hashKey([input.eventKey, input.templateKey, input.to, subject, finalText]);

  const existing = await db.emailMessageLog
    .findUnique({ where: { idempotencyKey } })
    .catch(() => null);
  if (existing && (existing.status === "SENT" || existing.status === "SKIPPED")) {
    return {
      delivered: existing.status === "SENT",
      skipped: existing.status === "SKIPPED",
      provider: existing.provider,
      reason: "duplicate",
    };
  }

  if (input.optionalCategory && input.userId) {
    const allowed = await canSendOptionalEmail(input.userId, input.optionalCategory);
    if (!allowed) {
      await db.emailMessageLog
        .upsert({
          where: { idempotencyKey },
          update: { status: "SKIPPED", error: "preference_opt_out" },
          create: {
            idempotencyKey,
            eventKey: input.eventKey,
            templateKey: template.key,
            templateId: template.id,
            userId: input.userId,
            toEmail: input.to,
            subject,
            status: "SKIPPED",
            provider: "noop",
            error: "preference_opt_out",
            attempts: 1,
            lastAttemptAt: new Date(),
            metadata: input.metadata,
          },
        })
        .catch((error) => log.warn("email skip log failed", { error: String(error) }));
      return { delivered: false, skipped: true, provider: "noop", reason: "preference_opt_out" };
    }
  }

  const logRow = await db.emailMessageLog.upsert({
    where: { idempotencyKey },
    update: {
      attempts: { increment: 1 },
      lastAttemptAt: new Date(),
      subject,
      toEmail: input.to,
      userId: input.userId ?? null,
      templateId: template.id,
      templateKey: template.key,
      status: "PENDING",
      error: null,
      metadata: input.metadata,
    },
    create: {
      idempotencyKey,
      eventKey: input.eventKey,
      templateKey: template.key,
      templateId: template.id,
      userId: input.userId ?? null,
      toEmail: input.to,
      subject,
      status: "PENDING",
      provider: "noop",
      attempts: 1,
      lastAttemptAt: new Date(),
      metadata: input.metadata,
    },
  });

  const result = await sendEmail({ to: input.to, subject, text: finalText, html: finalHtml }, undefined, { log: false });
  await db.emailMessageLog
    .update({
      where: { id: logRow.id },
      data: {
        status: result.delivered ? "SENT" : "FAILED",
        provider: result.provider,
        error: result.delivered ? null : (result.reason ?? "delivery_failed"),
        sentAt: result.delivered ? new Date() : null,
      },
    })
    .catch((error) => log.warn("email log update failed", { error: String(error) }));

  return {
    delivered: result.delivered,
    skipped: false,
    provider: result.provider,
    reason: result.reason,
  };
}

// --- Admin template management -------------------------------------------------

function requireCommsAdmin(actor: SessionUser): CommDenial | null {
  return hasPermission(actor, "notifications:admin")
    ? null
    : { ok: false, code: "FORBIDDEN", message: "Notification administration required." };
}

export async function listEmailTemplates(actor: SessionUser) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  await ensureDefaultEmailTemplates();
  const items = await db.emailTemplate.findMany({
    orderBy: [{ system: "desc" }, { updatedAt: "desc" }],
  });
  return { ok: true as const, data: items };
}

export async function getEmailTemplate(actor: SessionUser, id: string) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  await ensureDefaultEmailTemplates();
  const item = await db.emailTemplate.findUnique({
    where: { id },
    include: { versions: { orderBy: { version: "desc" }, take: 10 } },
  });
  if (!item) return { ok: false as const, code: "NOT_FOUND" as const, message: "Template not found." };
  return { ok: true as const, data: item };
}

export interface EmailTemplateInput {
  id?: string;
  key: string;
  name: string;
  category: string;
  subject: string;
  textBody: string;
  htmlBody?: string | null;
  description?: string | null;
  enabled: boolean;
  status: "DRAFT" | "ACTIVE" | "INACTIVE" | "ARCHIVED";
  variables?: string[];
}

export async function saveEmailTemplate(actor: SessionUser, input: EmailTemplateInput) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  const key = input.key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!key || !input.name.trim() || !input.subject.trim() || !input.textBody.trim()) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Key, name, subject and text body are required." };
  }
  if (input.subject.length > 200 || input.textBody.length > 10_000 || (input.htmlBody?.length ?? 0) > 20_000) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Template content exceeds allowed length." };
  }
  const validation = validateTemplateVariables(input.subject, input.textBody, input.htmlBody ?? "");
  if (!validation.ok) {
    return {
      ok: false as const,
      code: "VALIDATION" as const,
      message: `Unknown template variables: ${validation.unknown.join(", ")}`,
    };
  }
  const variables = input.variables ?? extractTemplateVariables(input.subject, input.textBody, input.htmlBody ?? "");

  if (input.id) {
    const before = await db.emailTemplate.findUnique({ where: { id: input.id } });
    if (!before) return { ok: false as const, code: "NOT_FOUND" as const, message: "Template not found." };
    const updated = await db.emailTemplate.update({
      where: { id: input.id },
      data: {
        key,
        name: input.name.trim(),
        category: input.category.trim() || "general",
        subject: input.subject,
        textBody: input.textBody,
        htmlBody: input.htmlBody || null,
        description: input.description || null,
        enabled: input.enabled,
        status: input.status,
        variables,
        version: { increment: 1 },
        updatedById: actor.id,
      },
    });
    await db.emailTemplateVersion.create({
      data: {
        templateId: updated.id,
        version: updated.version,
        subject: updated.subject,
        textBody: updated.textBody,
        htmlBody: updated.htmlBody,
        variables: variables,
        status: updated.status,
        enabled: updated.enabled,
        changedById: actor.id,
      },
    });
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: "communications.email_template_updated",
      targetType: "EmailTemplate",
      targetId: updated.id,
      metadata: { key: updated.key, version: updated.version },
    });
    return { ok: true as const, data: updated };
  }

  try {
    const created = await db.emailTemplate.create({
      data: {
        key,
        name: input.name.trim(),
        category: input.category.trim() || "general",
        subject: input.subject,
        textBody: input.textBody,
        htmlBody: input.htmlBody || null,
        description: input.description || null,
        enabled: input.enabled,
        status: input.status,
        variables,
        createdById: actor.id,
        updatedById: actor.id,
      },
    });
    await db.emailTemplateVersion.create({
      data: {
        templateId: created.id,
        version: created.version,
        subject: created.subject,
        textBody: created.textBody,
        htmlBody: created.htmlBody,
        variables,
        status: created.status,
        enabled: created.enabled,
        changedById: actor.id,
      },
    });
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: "communications.email_template_created",
      targetType: "EmailTemplate",
      targetId: created.id,
      metadata: { key: created.key },
    });
    return { ok: true as const, data: created };
  } catch (error) {
    return { ok: false as const, code: "CONFLICT" as const, message: `Template key already exists or could not be saved: ${String(error)}` };
  }
}

export async function setEmailTemplateEnabled(actor: SessionUser, id: string, enabled: boolean) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  const item = await db.emailTemplate
    .update({ where: { id }, data: { enabled, updatedById: actor.id } })
    .catch(() => null);
  if (!item) return { ok: false as const, code: "NOT_FOUND" as const, message: "Template not found." };
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "communications.email_template_toggled",
    targetType: "EmailTemplate",
    targetId: item.id,
    metadata: { enabled },
  });
  return { ok: true as const, data: item };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendTemplateTest(actor: SessionUser, input: { templateId: string; to: string }) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  const to = input.to.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(to)) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Enter a valid test email address." };
  }
  const recent = await db.auditLog.findFirst({
    where: {
      actorId: actor.id,
      action: "communications.email_template_test_sent",
      createdAt: { gte: new Date(Date.now() - 60_000) },
    },
    select: { id: true },
  });
  if (recent) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Wait a minute before sending another template test." };
  }
  const template = await db.emailTemplate.findUnique({ where: { id: input.templateId } });
  if (!template) return { ok: false as const, code: "NOT_FOUND" as const, message: "Template not found." };

  const outcome = await sendTemplatedEmail({
    eventKey: "admin.template_test",
    templateKey: template.key,
    to,
    userId: actor.id,
    idempotencyKey: hashKey(["test", template.id, to, Date.now()]),
    variables: {
      name: actor.name ?? "Admin",
      email: to,
      actionUrl: process.env.APP_URL ?? "",
      announcementTitle: "Sample announcement",
      announcementMessage: "This is a template test message.",
      courseName: "Sample course",
      planName: "Sample plan",
      amount: "NGN 0",
    },
    metadata: { test: true, actorId: actor.id },
  });

  await db.emailTemplate
    .update({ where: { id: template.id }, data: { lastTestedAt: new Date(), lastTestedTo: to } })
    .catch(() => null);
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "communications.email_template_test_sent",
    targetType: "EmailTemplate",
    targetId: template.id,
    targetEmail: to,
    outcome: outcome.delivered ? "SUCCESS" : "FAILURE",
    reason: outcome.reason?.slice(0, 300),
    metadata: { provider: outcome.provider },
  });
  return { ok: true as const, data: outcome };
}

// --- Dashboard metrics & logs --------------------------------------------------

export async function getCommunicationDashboard(actor: SessionUser) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  await ensureDefaultEmailTemplates();
  const [messageGroups, announcementCounts, deliveryCounts, recentMessages, recentAnnouncements] =
    await Promise.all([
      db.emailMessageLog.groupBy({ by: ["status"], _count: { _all: true } }),
      db.announcement.groupBy({ by: ["status"], _count: { _all: true } }),
      db.announcementDelivery.groupBy({ by: ["channel", "status"], _count: { _all: true } }),
      db.emailMessageLog.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
      db.announcement.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { createdBy: { select: { email: true } }, _count: { select: { deliveries: true } } },
      }),
    ]);
  const statusCount = <T extends string>(groups: { status: T; _count: { _all: number } }[]) =>
    Object.fromEntries(groups.map((g) => [g.status, g._count._all])) as Record<T, number>;
  return {
    ok: true as const,
    data: {
      emailConfigured: emailConfigured(),
      emailByStatus: statusCount(messageGroups),
      announcementsByStatus: statusCount(announcementCounts),
      deliveries: deliveryCounts.map((row) => ({
        channel: row.channel,
        status: row.status,
        count: row._count._all,
      })),
      recentMessages,
      recentAnnouncements,
    },
  };
}

export async function listEmailMessages(
  actor: SessionUser,
  input: { status?: string; eventKey?: string; page?: number } = {},
) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const pageSize = 30;
  const where: Prisma.EmailMessageLogWhereInput = {
    ...(input.status ? { status: input.status as Prisma.EnumEmailMessageStatusFilter["equals"] } : {}),
    ...(input.eventKey ? { eventKey: input.eventKey } : {}),
  };
  const [rows, total] = await Promise.all([
    db.emailMessageLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
    db.emailMessageLog.count({ where }),
  ]);
  return { ok: true as const, data: { rows, total, pages: Math.max(1, Math.ceil(total / pageSize)), page } };
}
