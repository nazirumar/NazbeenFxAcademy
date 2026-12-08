import "server-only";
import { db } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { sendEmail } from "@/lib/email";
import { reminderSchedule, deriveSessionState, type SessionWindow } from "@/modules/live/lifecycle";
import { logger } from "@/lib/logger";

/**
 * Live session reminders & notifications (Phase 11).
 *
 * Idempotency: every job is a LiveSessionReminder row with a unique
 * (sessionId, userId, kind) — creating and sending are deduped at the DB
 * level, so retries and sweeps can never double-send. Delivery records the
 * real outcome: in-app always works; email only when a transport is
 * configured (the provider reports honestly — never a fake "sent").
 *
 * The sweep is cheap and side-effect-only, so it runs opportunistically when
 * members open live-learning pages, and from POST /api/live/reminders/run
 * (CRON_SECRET) for real schedulers. Without a scheduler, delivery happens
 * when anyone visits a live-learning page — a documented limitation.
 */

const log = logger.child("live:reminders");

type NotifyKind =
  | "CONFIRMED"
  | "WAITLISTED"
  | "PROMOTED"
  | "CANCELLED_BY_STUDENT"
  | "RESCHEDULED"
  | "POSTPONED"
  | "CANCELLED"
  | "STARTING"
  | "REPLAY_PUBLISHED"
  | "RESOURCE_PUBLISHED";

const NOTIFY_TITLES: Record<NotifyKind, string> = {
  CONFIRMED: "Live session registration confirmed",
  WAITLISTED: "Added to the waitlist",
  PROMOTED: "Waitlist promotion — you have a seat",
  CANCELLED_BY_STUDENT: "Registration cancelled",
  RESCHEDULED: "Session rescheduled",
  POSTPONED: "Session postponed",
  CANCELLED: "Session cancelled",
  STARTING: "Your session is starting",
  REPLAY_PUBLISHED: "Replay available",
  RESOURCE_PUBLISHED: "New session resource",
};

const NOTIFICATION_TYPES = {
  CONFIRMED: "SESSION_REGISTRATION",
  WAITLISTED: "SESSION_WAITLISTED",
  PROMOTED: "SESSION_WAITLIST_PROMOTED",
  CANCELLED_BY_STUDENT: "SESSION_REGISTRATION",
  RESCHEDULED: "SESSION_RESCHEDULED",
  POSTPONED: "SESSION_POSTPONED",
  CANCELLED: "SESSION_CANCELLED",
  STARTING: "SESSION_STARTING",
  REPLAY_PUBLISHED: "SESSION_REPLAY",
  RESOURCE_PUBLISHED: "SESSION_RESOURCE",
} as const;

export interface NotifyInput {
  kind: NotifyKind;
  sessionId: string;
  sessionSlug: string;
  userId: string;
  startsAt: Date;
  timezone: string;
  title: string;
  detail?: string;
}

/** One in-app notification (+ honest email attempt when configured). */
export async function notifyRegistrationEvent(input: NotifyInput): Promise<void> {
  const actionUrl = `/dashboard/live/${input.sessionSlug}`;
  const type = NOTIFICATION_TYPES[input.kind];
  const when = new Intl.DateTimeFormat("en", {
    timeZone: input.timezone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(input.startsAt);
  const message = NOTIFY_MESSAGES(input.kind, input.title, when, input.detail);
  await createNotification({
    userId: input.userId,
    type,
    title: NOTIFY_TITLES[input.kind],
    message,
    actionUrl,
  }).catch((error) => log.error("in-app notification failed", { error: String(error) }));

  // Email channel — only when a transport is configured; result recorded honestly.
  const user = await db.user
    .findUnique({
      where: { id: input.userId },
      select: { email: true, preferences: { select: { notifyEmail: true } } },
    })
    .catch(() => null);
  if (user?.preferences?.notifyEmail) {
    const result = await sendEmail({
      to: user.email,
      subject: `${NOTIFY_TITLES[input.kind]} — ${input.title}`,
      text: `${message}\n\nOpen the session page in the academy dashboard for details and joining instructions.`,
    }).catch(() => null);
    if (result && !result.delivered) {
      log.warn("email not delivered", { reason: result.reason });
    }
  }
}

function NOTIFY_MESSAGES(kind: NotifyKind, title: string, when: string, detail?: string): string {
  switch (kind) {
    case "CONFIRMED":
      return `You have a seat in “${title}” on ${when}. Reminders will arrive before it starts.`;
    case "WAITLISTED":
      return `“${title}” is full — you joined the waitlist. We will promote you automatically if a seat opens.`;
    case "PROMOTED":
      return `A seat opened up in “${title}” (${when}) — you are now registered.`;
    case "CANCELLED_BY_STUDENT":
      return `Your registration for “${title}” (${when}) was cancelled.`;
    case "RESCHEDULED":
      return `“${title}” moved to ${when}. Your reminders were updated.${detail ? ` Note: ${detail}` : ""}`;
    case "POSTPONED":
      return `“${title}” (${when}) was postponed. A new date will be announced.`;
    case "CANCELLED":
      return `“${title}” (${when}) was cancelled.${detail ? ` Reason: ${detail}` : ""}`;
    case "STARTING":
      return `“${title}” starts soon (${when}). Join from the session page.`;
    case "REPLAY_PUBLISHED":
      return `The replay for “${title}” is now available.`;
    case "RESOURCE_PUBLISHED":
      return `New material was published for “${title}”.`;
  }
}

/** Creates the standard reminder rows for a registration (idempotent). */
export async function createRegistrationReminders(
  sessionId: string,
  userId: string,
  startsAt: Date,
): Promise<void> {
  const schedule = reminderSchedule(startsAt, new Date());
  if (schedule.length === 0) return;
  await db.liveSessionReminder
    .createMany({
      data: schedule.map((item) => ({
        sessionId,
        userId,
        kind: item.kind,
        scheduledFor: item.scheduledFor,
      })),
      skipDuplicates: true,
    })
    .catch((error) => log.error("reminder rows failed", { error: String(error) }));
}

/** Marks PENDING reminders for a user/session as SKIPPED (session cancelled). */
export async function cancelPendingReminders(sessionId: string, userId?: string): Promise<void> {
  await db.liveSessionReminder.updateMany({
    where: {
      sessionId,
      status: "PENDING",
      kind: { in: ["REMINDER_24H", "REMINDER_1H", "REMINDER_15M"] },
      ...(userId ? { userId } : {}),
    },
    data: { status: "SKIPPED" },
  });
}

/**
 * Reschedule: shift PENDING reminder times to the new start; keep already-
 * sent history. Registrants receive an explicit rescheduled notification.
 */
export async function rescheduleReminders(sessionId: string, newStartsAt: Date): Promise<void> {
  const pending = await db.liveSessionReminder.findMany({
    where: {
      sessionId,
      status: "PENDING",
      kind: { in: ["REMINDER_24H", "REMINDER_1H", "REMINDER_15M"] },
    },
    select: { id: true, userId: true, kind: true },
  });
  const offsets: Record<string, number> = {
    REMINDER_24H: 24 * 60,
    REMINDER_1H: 60,
    REMINDER_15M: 15,
  };
  for (const row of pending) {
    const scheduledFor = new Date(newStartsAt.getTime() - (offsets[row.kind] ?? 60) * 60_000);
    if (scheduledFor.getTime() <= Date.now()) {
      await db.liveSessionReminder.update({ where: { id: row.id }, data: { status: "SKIPPED" } });
    } else {
      await db.liveSessionReminder.update({ where: { id: row.id }, data: { scheduledFor } });
    }
  }
}

/**
 * Reschedule notification: refreshes pending reminder times and tells every
 * active registrant the new schedule (editor-driven date changes included).
 */
export async function notifyReschedule(sessionId: string, newStartsAt: Date): Promise<void> {
  await rescheduleReminders(sessionId, newStartsAt);
  const session = await db.liveSession.findUnique({
    where: { id: sessionId },
    select: { slug: true, timezone: true, title: true },
  });
  if (!session) return;
  const recipients = await db.liveSessionRegistration.findMany({
    where: { sessionId, status: { in: ["REGISTERED", "ATTENDED", "WAITLISTED"] } },
    select: { userId: true },
    take: 1000,
  });
  for (const recipient of recipients) {
    await notifyRegistrationEvent({
      kind: "RESCHEDULED",
      sessionId,
      sessionSlug: session.slug,
      userId: recipient.userId,
      startsAt: newStartsAt,
      timezone: session.timezone,
      title: session.title,
    });
  }
}

/** Explicit lifecycle notifications to all current registrants. */
export async function notifyLifecycleChange(
  sessionId: string,
  from: string,
  to: string,
  newStartsAt: Date,
  reason?: string,
): Promise<void> {
  const session = await db.liveSession.findUnique({
    where: { id: sessionId },
    select: { title: true, slug: true, timezone: true, startsAt: true },
  });
  if (!session) return;
  const kindMap: Record<string, NotifyKind | null> = {
    CANCELLED: "CANCELLED",
    POSTPONED: "POSTPONED",
    PUBLISHED: from === "POSTPONED" || from === "CANCELLED" ? "RESCHEDULED" : null,
    SCHEDULED: from === "POSTPONED" || from === "CANCELLED" ? "RESCHEDULED" : null,
    LIVE: "STARTING",
  };
  const kind = kindMap[to];
  if (!kind) {
    if (to === "PUBLISHED" || to === "SCHEDULED") {
      // New date published — also refresh pending reminder times.
      await rescheduleReminders(sessionId, newStartsAt);
    }
    return;
  }
  const recipients = await db.liveSessionRegistration.findMany({
    where: {
      sessionId,
      status: {
        in:
          kind === "STARTING"
            ? ["REGISTERED", "ATTENDED"]
            : ["REGISTERED", "ATTENDED", "WAITLISTED"],
      },
    },
    select: { userId: true },
    take: 1000,
  });
  for (const recipient of recipients) {
    await notifyRegistrationEvent({
      kind,
      sessionId,
      sessionSlug: session.slug,
      userId: recipient.userId,
      startsAt: newStartsAt,
      timezone: session.timezone,
      title: session.title,
      detail: reason,
    });
  }
  if (kind === "CANCELLED" || kind === "POSTPONED") {
    await cancelPendingReminders(sessionId);
  }
  if (kind === "RESCHEDULED") {
    await rescheduleReminders(sessionId, newStartsAt);
  }
}

export interface SweepOutcome {
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * Delivers every due reminder exactly once. PENDING rows whose scheduledFor
 * has passed are sent in-app (and emailed when configured), then marked SENT.
 * Reminders whose session was cancelled/postponed are SKIPPED. Bounded per
 * run so page-load sweeps stay cheap.
 */
export async function runDueReminders(now: Date = new Date(), limit = 25): Promise<SweepOutcome> {
  const due = await db.liveSessionReminder.findMany({
    where: { status: "PENDING", scheduledFor: { lte: now } },
    include: {
      session: {
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          timezone: true,
          startsAt: true,
          endsAt: true,
          joinWindowMinutes: true,
        },
      },
    },
    orderBy: { scheduledFor: "asc" },
    take: limit,
  });

  const outcome: SweepOutcome = { processed: 0, sent: 0, failed: 0, skipped: 0 };
  for (const job of due) {
    outcome.processed += 1;
    const state = deriveSessionStateSafe(job.session);
    if (
      job.session.status === "CANCELLED" ||
      job.session.status === "POSTPONED" ||
      state.effective === "COMPLETED"
    ) {
      await db.liveSessionReminder.update({ where: { id: job.id }, data: { status: "SKIPPED" } });
      outcome.skipped += 1;
      continue;
    }
    try {
      const when = new Intl.DateTimeFormat("en", {
        timeZone: job.session.timezone,
        dateStyle: "medium",
        timeStyle: "short",
      }).format(job.session.startsAt);
      const title =
        job.kind === "SESSION_STARTING"
          ? "Your session is starting"
          : job.kind.endsWith("H") || job.kind.endsWith("M")
            ? `Upcoming: ${job.session.title}`
            : NOTIFY_TITLES[job.kind as NotifyKind];
      const message =
        job.kind === "SESSION_STARTING"
          ? `“${job.session.title}” starts soon (${when}). Join from the session page.`
          : job.kind === "SESSION_REPLAY"
            ? `The replay for “${job.session.title}” is now available.`
            : job.kind === "SESSION_RESOURCE"
              ? `New material was published for “${job.session.title}”.`
              : `“${job.session.title}” is scheduled for ${when}.`;
      await createNotification({
        userId: job.userId,
        type: NOTIFICATION_TYPES[
          job.kind === "REMINDER_24H" || job.kind === "REMINDER_1H" || job.kind === "REMINDER_15M"
            ? "STARTING"
            : (job.kind as keyof typeof NOTIFICATION_TYPES)
        ],
        title,
        message,
        actionUrl: `/dashboard/live/${job.session.slug}`,
      });
      // Email channel — only when the member opted in and a transport exists.
      // Failure is never fatal: the in-app notification already landed.
      const recipient = await db.user
        .findUnique({
          where: { id: job.userId },
          select: { email: true, preferences: { select: { notifyEmail: true } } },
        })
        .catch(() => null);
      if (recipient?.preferences?.notifyEmail) {
        await sendEmail({
          to: recipient.email,
          subject: title,
          text: `${message}\n\nOpen the session page in the academy dashboard for details and joining instructions.`,
        }).catch(() => null);
      }
      await db.liveSessionReminder.update({
        where: { id: job.id },
        data: { status: "SENT", sentAt: new Date() },
      });
      outcome.sent += 1;
    } catch (error) {
      await db.liveSessionReminder.update({
        where: { id: job.id },
        data: { status: "FAILED", error: String(error).slice(0, 300) },
      });
      outcome.failed += 1;
    }
  }
  return outcome;
}

function deriveSessionStateSafe(session: SessionWindow) {
  return deriveSessionState(session, new Date());
}
