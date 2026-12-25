import "server-only";
import { audienceWhere } from "./audience";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { createNotification } from "@/lib/notifications";
import { logger } from "@/lib/logger";
import { hasPermission } from "@/modules/auth/roles";
import type { CommunicationAudience, CommunicationChannel } from "@prisma/client";
import type { SessionUser } from "@/types/auth";
import { hashKey, sendTemplatedEmail, type CommDenial } from "./service";

const log = logger.child("communications:announcements");

const MAX_RECIPIENTS = 5000;
const BATCH_SIZE = 100;
const MAX_BATCHES_PER_RUN = 20;

function requireCommsAdmin(actor: SessionUser): CommDenial | null {
  return hasPermission(actor, "notifications:admin")
    ? null
    : { ok: false, code: "FORBIDDEN", message: "Notification administration required." };
}

export function isValidAudience(value: string): value is CommunicationAudience {
  return ["ALL", "STUDENTS", "INSTRUCTORS", "ACTIVE_SUBSCRIBERS", "COURSE_ENROLLEES", "PLAN_MEMBERS"].includes(value);
}

export async function estimateCommunicationAudience(
  actor: SessionUser,
  audience: CommunicationAudience,
  audienceRef?: string | null,
) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  if (!isValidAudience(audience)) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Invalid audience." };
  }
  const count = await db.user.count({ where: audienceWhere(audience, audienceRef) });
  return { ok: true as const, data: { count, capped: count > MAX_RECIPIENTS, max: MAX_RECIPIENTS, emailConfigured: emailConfigured() } };
}

export interface AnnouncementInput {
  id?: string;
  title: string;
  message: string;
  category?: string;
  audience: CommunicationAudience;
  audienceRef?: string | null;
  publishInApp: boolean;
  sendEmail: boolean;
  scheduledAt?: string | null;
  confirmed?: boolean;
}

function validate(input: AnnouncementInput): CommDenial | null {
  if (!isValidAudience(input.audience)) return { ok: false, code: "VALIDATION", message: "Invalid audience." };
  if (input.title.trim().length < 3 || input.title.trim().length > 120) {
    return { ok: false, code: "VALIDATION", message: "Title must be 3-120 characters." };
  }
  if (input.message.trim().length < 10 || input.message.trim().length > 2000) {
    return { ok: false, code: "VALIDATION", message: "Message must be 10-2000 characters." };
  }
  if (!input.publishInApp && !input.sendEmail) {
    return { ok: false, code: "VALIDATION", message: "Select at least one delivery channel." };
  }
  if (input.sendEmail && !emailConfigured()) {
    return { ok: false, code: "VALIDATION", message: "Email transport is not configured; email delivery would be impossible." };
  }
  return null;
}

export async function saveAnnouncement(actor: SessionUser, input: AnnouncementInput) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  const invalid = validate(input);
  if (invalid) return invalid;

  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (scheduledAt && (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now() + 60_000)) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Scheduled time must be at least one minute in the future." };
  }
  const status: "SCHEDULED" | "DRAFT" = scheduledAt ? "SCHEDULED" : "DRAFT";
  const channels: CommunicationChannel[] = [
    ...(input.publishInApp ? ["IN_APP" as const] : []),
    ...(input.sendEmail ? ["EMAIL" as const] : []),
  ];
  const data = {
    title: input.title.trim(),
    message: input.message.trim(),
    category: input.category?.trim() || "general",
    audience: input.audience,
    audienceRef: input.audienceRef?.trim() || null,
    channels,
    publishInApp: input.publishInApp,
    sendEmail: input.sendEmail,
    scheduledAt,
    status,
    confirmedAt: input.confirmed ? new Date() : null,
    updatedById: actor.id,
  };

  if (input.id) {
    const existing = await db.announcement.findUnique({ where: { id: input.id } });
    if (!existing) return { ok: false as const, code: "NOT_FOUND" as const, message: "Announcement not found." };
    if (existing.status !== "DRAFT" && existing.status !== "SCHEDULED") {
      return { ok: false as const, code: "CONFLICT" as const, message: "Only draft or scheduled announcements can be edited." };
    }
    const updated = await db.announcement.update({ where: { id: input.id }, data });
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: "communications.announcement_saved",
      targetType: "Announcement",
      targetId: updated.id,
      metadata: { status: updated.status, audience: updated.audience },
    });
    return { ok: true as const, data: updated };
  }

  const created = await db.announcement.create({
    data: { ...data, createdById: actor.id },
  });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "communications.announcement_saved",
    targetType: "Announcement",
    targetId: created.id,
    metadata: { status: created.status, audience: created.audience },
  });
  return { ok: true as const, data: created };
}

export async function publishAnnouncement(actor: SessionUser, id: string, confirmed: boolean) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  if (!confirmed) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Confirmation is required before publishing." };
  }
  const existing = await db.announcement.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, code: "NOT_FOUND" as const, message: "Announcement not found." };
  if (existing.status === "PUBLISHED" || existing.status === "ARCHIVED") {
    return { ok: false as const, code: "CONFLICT" as const, message: "Announcement was already published or archived." };
  }
  const estimate = await db.user.count({ where: audienceWhere(existing.audience, existing.audienceRef) });
  if (estimate > MAX_RECIPIENTS) {
    return { ok: false as const, code: "VALIDATION" as const, message: `Audience exceeds the ${MAX_RECIPIENTS} recipient limit.` };
  }
  // Abuse safeguard: one publish per admin per 10 minutes.
  const recent = await db.auditLog.findFirst({
    where: {
      actorId: actor.id,
      action: "communications.announcement_published",
      createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
    },
    select: { id: true },
  });
  if (recent) {
    return { ok: false as const, code: "VALIDATION" as const, message: "Rate limit: one announcement publish per 10 minutes." };
  }

  const updated = await db.announcement.update({
    where: { id },
    data: { status: "PUBLISHED", publishedAt: new Date(), confirmedAt: new Date(), updatedById: actor.id },
  });
  const summary = await deliverAnnouncement(id);
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "communications.announcement_published",
    targetType: "Announcement",
    targetId: id,
    metadata: { audience: updated.audience, ...summary },
  });
  return { ok: true as const, data: { id, ...summary } };
}

export async function archiveAnnouncement(actor: SessionUser, id: string) {
  const denied = requireCommsAdmin(actor);
  if (denied) return denied;
  const updated = await db.announcement
    .update({ where: { id }, data: { status: "ARCHIVED", archivedAt: new Date(), updatedById: actor.id } })
    .catch(() => null);
  if (!updated) return { ok: false as const, code: "NOT_FOUND" as const, message: "Announcement not found." };
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "communications.announcement_archived",
    targetType: "Announcement",
    targetId: id,
  });
  return { ok: true as const, data: updated };
}

export interface DeliverySummary {
  enqueued: number;
  sent: number;
  skipped: number;
  failed: number;
  remaining: number;
}

/**
 * Idempotent, batched delivery for one published announcement. Safe to call
 * repeatedly (cron retries): AnnouncementDelivery.idempotencyKey is unique and
 * EmailMessageLog.idempotencyKey prevents duplicate provider calls.
 */
export async function deliverAnnouncement(id: string): Promise<DeliverySummary> {
  const announcement = await db.announcement.findUnique({ where: { id } });
  if (!announcement || announcement.status !== "PUBLISHED") {
    return { enqueued: 0, sent: 0, skipped: 0, failed: 0, remaining: 0 };
  }
  const recipients = await db.user.findMany({
    where: audienceWhere(announcement.audience, announcement.audienceRef),
    select: { id: true, email: true, preferences: { select: { notifyAnnouncements: true } } },
    take: MAX_RECIPIENTS,
  });
  const channels: CommunicationChannel[] = [
    ...(announcement.publishInApp ? ["IN_APP" as const] : []),
    ...(announcement.sendEmail ? ["EMAIL" as const] : []),
  ];
  const deliveryRows = recipients.flatMap((user) =>
    channels.map((channel) => ({
      announcementId: id,
      userId: user.id,
      channel,
      status: "PENDING" as const,
      idempotencyKey: hashKey(["announcement", id, channel, user.id]),
    })),
  );
  if (deliveryRows.length > 0) {
    await db.announcementDelivery.createMany({ data: deliveryRows, skipDuplicates: true });
  }

  const pending = await db.announcementDelivery.findMany({
    where: {
      announcementId: id,
      OR: [{ status: "PENDING" }, { status: "FAILED", attempts: { lt: 3 } }],
    },
    orderBy: { createdAt: "asc" },
    take: BATCH_SIZE * MAX_BATCHES_PER_RUN,
    include: { user: { select: { id: true, email: true, name: true, preferences: { select: { notifyAnnouncements: true } } } } },
  });

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const delivery of pending) {
    try {
      if (delivery.channel === "IN_APP") {
        if (delivery.user.preferences && !delivery.user.preferences.notifyAnnouncements) {
          await db.announcementDelivery.update({ where: { id: delivery.id }, data: { status: "SKIPPED", error: "preference_opt_out", sentAt: new Date(), attempts: { increment: 1 } } });
          skipped += 1;
          continue;
        }
        await createNotification({
          userId: delivery.userId,
          title: announcement.title,
          message: announcement.message,
          type: "ANNOUNCEMENT",
        });
        await db.announcementDelivery.update({ where: { id: delivery.id }, data: { status: "SENT", sentAt: new Date(), error: null, attempts: { increment: 1 } } });
        sent += 1;
        continue;
      }

      const outcome = await sendTemplatedEmail({
        eventKey: `announcement.${id}`,
        templateKey: "announcement.general",
        to: delivery.user.email,
        userId: delivery.userId,
        idempotencyKey: delivery.idempotencyKey,
        optionalCategory: "announcement",
        variables: {
          name: delivery.user.name ?? "there",
          email: delivery.user.email,
          announcementTitle: announcement.title,
          announcementMessage: announcement.message,
          actionUrl: process.env.APP_URL ?? "",
        },
        metadata: { announcementId: id },
      });
      const status = outcome.delivered ? "SENT" : outcome.skipped ? "SKIPPED" : "FAILED";
      await db.announcementDelivery.update({
        where: { id: delivery.id },
        data: { status, error: outcome.reason ?? null, sentAt: outcome.delivered ? new Date() : null, attempts: { increment: 1 } },
      });
      if (status === "SENT") sent += 1;
      else if (status === "SKIPPED") skipped += 1;
      else failed += 1;
    } catch (error) {
      failed += 1;
      log.warn("announcement delivery failed", { id: delivery.id, error: String(error) });
      await db.announcementDelivery
        .update({ where: { id: delivery.id }, data: { status: "FAILED", error: String(error).slice(0, 300), attempts: { increment: 1 } } })
        .catch(() => null);
    }
  }
  const remaining = await db.announcementDelivery.count({
    where: { announcementId: id, status: { in: ["PENDING", "FAILED"] } },
  });
  return { enqueued: deliveryRows.length, sent, skipped, failed, remaining };
}

/** Cron handler: due scheduled announcements + retry pending/failed deliveries. */
export async function runCommunicationJobs(now: Date = new Date()) {
  const due = await db.announcement.findMany({
    where: {
      OR: [
        { status: "SCHEDULED", scheduledAt: { lte: now } },
        { status: "PUBLISHED" },
      ],
    },
    select: { id: true, status: true },
    take: 10,
  });
  let published = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const item of due) {
    if (item.status === "SCHEDULED") {
      await db.announcement.update({
        where: { id: item.id },
        data: { status: "PUBLISHED", publishedAt: now },
      });
      published += 1;
    }
    const result = await deliverAnnouncement(item.id);
    sent += result.sent;
    skipped += result.skipped;
    failed += result.failed;
  }
  return { published, sent, skipped, failed };
}
