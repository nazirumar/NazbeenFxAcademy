import "server-only";
import { getAppBaseUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import { weeklyDigestEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { createNotification } from "@/lib/notifications";
import { sendEventEmail } from "@/modules/communications/events";

/**
 * Weekly progress digest — the retention email that uses data the academy
 * already records: lessons finished, study time, journal entries and live
 * sessions attended. Nothing is estimated, inflated or fabricated: every
 * number comes from a real row inside the last 7 days, and a member with no
 * activity gets no digest at all.
 *
 * The in-app notification is always written; email is sent only to members
 * who opted in (`UserPreference.notifyEmail`). Re-running the job within the
 * same week is a no-op thanks to the existing-notification check.
 */

const log = logger.child("dashboard:digest");
const DAY_MS = 86_400_000;

export const WEEKLY_DIGEST_TITLE = "Your week at Nazbeen Academy";

export function digestWindow(now: Date): { since: Date; until: Date } {
  return { since: new Date(now.getTime() - 7 * DAY_MS), until: now };
}

export interface DigestStats {
  lessons: number;
  studyMinutes: number;
  trades: number;
  liveSessions: number;
}

export interface WeeklyDigestOutcome {
  activeMembers: number;
  created: number;
  emailed: number;
  alreadySent: number;
}

function bump(map: Map<string, DigestStats>, userId: string, patch: Partial<DigestStats>): void {
  const current = map.get(userId) ?? { lessons: 0, studyMinutes: 0, trades: 0, liveSessions: 0 };
  map.set(userId, {
    lessons: current.lessons + (patch.lessons ?? 0),
    studyMinutes: current.studyMinutes + (patch.studyMinutes ?? 0),
    trades: current.trades + (patch.trades ?? 0),
    liveSessions: current.liveSessions + (patch.liveSessions ?? 0),
  });
}

export function digestMessage(stats: DigestStats): string {
  const parts: string[] = [];
  if (stats.lessons > 0)
    parts.push(`${stats.lessons} lesson${stats.lessons === 1 ? "" : "s"} completed`);
  if (stats.studyMinutes > 0) parts.push(`${stats.studyMinutes} min studied`);
  if (stats.trades > 0)
    parts.push(`${stats.trades} trade${stats.trades === 1 ? "" : "s"} journaled`);
  if (stats.liveSessions > 0)
    parts.push(`${stats.liveSessions} live session${stats.liveSessions === 1 ? "" : "s"} attended`);
  return `Your last 7 days: ${parts.join(" · ")}. Keep the process going.`;
}

export async function runWeeklyDigests(
  now: Date = new Date(),
  limit = 500,
): Promise<WeeklyDigestOutcome> {
  const { since } = digestWindow(now);

  const [lessonRows, studyRows, tradeRows, liveRows] = await Promise.all([
    db.lessonProgress.groupBy({
      by: ["userId"],
      where: { status: "COMPLETED", completedAt: { gte: since, lte: now } },
      _count: { _all: true },
    }),
    db.studySession.groupBy({
      by: ["userId"],
      where: { startedAt: { gte: since, lte: now } },
      _sum: { durationSeconds: true },
    }),
    db.journalTrade.groupBy({
      by: ["userId"],
      where: { createdAt: { gte: since, lte: now } },
      _count: { _all: true },
    }),
    db.liveSessionAttendance.groupBy({
      by: ["userId"],
      where: { status: { in: ["ATTENDED", "PARTIAL"] }, joinAt: { gte: since, lte: now } },
      _count: { _all: true },
    }),
  ]);

  const stats = new Map<string, DigestStats>();
  for (const row of lessonRows) bump(stats, row.userId, { lessons: row._count._all });
  for (const row of studyRows) {
    bump(stats, row.userId, { studyMinutes: Math.round((row._sum.durationSeconds ?? 0) / 60) });
  }
  for (const row of tradeRows) bump(stats, row.userId, { trades: row._count._all });
  for (const row of liveRows) bump(stats, row.userId, { liveSessions: row._count._all });

  if (stats.size === 0) {
    return { activeMembers: 0, created: 0, emailed: 0, alreadySent: 0 };
  }

  const recipients = await db.user.findMany({
    where: { id: { in: [...stats.keys()] }, status: "ACTIVE" },
    select: {
      id: true,
      email: true,
      name: true,
      preferences: { select: { notifyEmail: true } },
    },
    take: limit,
  });

  const alreadySentRows =
    recipients.length === 0
      ? []
      : await db.notification.findMany({
          where: {
            userId: { in: recipients.map((row) => row.id) },
            title: WEEKLY_DIGEST_TITLE,
            createdAt: { gte: since },
          },
          select: { userId: true },
        });
  const alreadySent = new Set(alreadySentRows.map((row) => row.userId));

  const baseUrl = getAppBaseUrl();
  let created = 0;
  let emailed = 0;
  for (const recipient of recipients) {
    if (alreadySent.has(recipient.id)) continue;
    const memberStats = stats.get(recipient.id);
    if (!memberStats) continue;

    const message = digestMessage(memberStats);
    await createNotification({
      userId: recipient.id,
      type: "ANNOUNCEMENT",
      title: WEEKLY_DIGEST_TITLE,
      message,
      actionUrl: "/dashboard",
    });
    created += 1;

    if (recipient.preferences?.notifyEmail) {
      const fallback = weeklyDigestEmail({
        to: recipient.email,
        name: recipient.name,
        summary: message,
        dashboardUrl: `${baseUrl}/dashboard`,
        preferencesUrl: `${baseUrl}/dashboard/settings`,
      });
      const result = await sendEventEmail({
        eventKey: "dashboard.weekly_digest",
        to: recipient.email,
        userId: recipient.id,
        variables: {
          name: recipient.name ?? "there",
          email: recipient.email,
          summary: message,
          actionUrl: `${baseUrl}/dashboard`,
        },
        idempotencyKey: `weekly-digest:${recipient.id}:${since.toISOString()}`,
        fallback,
      }).catch(() => null);
      if (result?.delivered) emailed += 1;
    }
  }

  if (created > 0) {
    log.info("weekly digest sent", { activeMembers: stats.size, created, emailed });
  }
  return {
    activeMembers: stats.size,
    created,
    emailed,
    alreadySent: recipients.length - created,
  };
}
