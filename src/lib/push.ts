import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { NotificationType } from "@prisma/client";

/**
 * Browser web push (VAPID).
 *
 * A push is a BEST-EFFORT mirror of an in-app notification — the in-app row is
 * the record of truth and is written first. Without VAPID keys the feature
 * reports itself as not configured and nothing is sent: no fake delivery.
 *
 * Category preferences apply: muting learning, course, announcement or
 * community notifications in Settings also mutes their push mirror.
 * Security, payment and subscription notifications are transactional and are
 * always pushed to subscribed devices.
 */

const log = logger.child("push");

export interface PushConfiguration {
  configured: boolean;
  publicKey: string | null;
}

/** Reads configuration without throwing when env is mid-migration. */
export function getPushConfiguration(): PushConfiguration {
  try {
    const env = getEnv();
    const configured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
    return { configured, publicKey: configured ? env.VAPID_PUBLIC_KEY! : null };
  } catch {
    return { configured: false, publicKey: null };
  }
}

let vapidReady = false;

function ensureVapid(): boolean {
  if (!getPushConfiguration().configured) return false;
  if (vapidReady) return true;
  const env = getEnv();
  setVapidDetails(env.VAPID_SUBJECT!, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
  vapidReady = true;
  return true;
}

/** Maps a notification type to the Settings preference that gates its push. */
export function pushAllowedForType(
  type: NotificationType,
  preferences: {
    notifyLearningReminders: boolean;
    notifyAnnouncements: boolean;
    notifyCourseUpdates: boolean;
    notifyCommunity: boolean;
  } | null,
): boolean {
  if (!preferences) return true;
  switch (type) {
    case "LEARNING_GOALS":
      return preferences.notifyLearningReminders;
    case "ANNOUNCEMENT":
      return preferences.notifyAnnouncements;
    case "COURSE_ENROLLMENT":
    case "LESSON_COMPLETION":
      return preferences.notifyCourseUpdates;
    case "COMMUNITY_REPLY":
    case "COMMUNITY_MENTION":
    case "COMMUNITY_ANSWER_ACCEPTED":
    case "COMMUNITY_THREAD_ACTIVITY":
    case "COMMUNITY_SPACE_ACTIVITY":
    case "COMMUNITY_MODERATION":
      return preferences.notifyCommunity;
    default:
      return true;
  }
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

export interface PushDeliverySummary {
  sent: number;
  failed: number;
  removed: number;
  skipped: number;
}

const MAX_SUBSCRIPTIONS_PER_USER = 20;
const MAX_FAILURES_BEFORE_REMOVAL = 10;

/**
 * Sends one payload to every subscribed device of a user. Expired endpoints
 * (404/410 from the push service) are deleted; transient failures increment a
 * counter and the row is removed after repeated failures.
 */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
  type: NotificationType,
): Promise<PushDeliverySummary> {
  const summary: PushDeliverySummary = { sent: 0, failed: 0, removed: 0, skipped: 0 };
  if (!ensureVapid()) {
    summary.skipped = 1;
    return summary;
  }

  const [subscriptions, preferences] = await Promise.all([
    db.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: MAX_SUBSCRIPTIONS_PER_USER,
      select: { id: true, endpoint: true, p256dh: true, auth: true, failureCount: true },
    }),
    db.userPreference.findUnique({
      where: { userId },
      select: {
        notifyLearningReminders: true,
        notifyAnnouncements: true,
        notifyCourseUpdates: true,
        notifyCommunity: true,
      },
    }),
  ]);

  if (subscriptions.length === 0) return summary;
  if (!pushAllowedForType(type, preferences)) {
    summary.skipped = subscriptions.length;
    return summary;
  }

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/dashboard/notifications",
  });

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          body,
          { TTL: 60 * 60, urgency: "normal" },
        );
        summary.sent += 1;
        await db.pushSubscription
          .update({ where: { id: subscription.id }, data: { lastUsedAt: new Date() } })
          .catch(() => undefined);
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
          summary.removed += 1;
        } else {
          summary.failed += 1;
          const nextFailures = subscription.failureCount + 1;
          if (nextFailures >= MAX_FAILURES_BEFORE_REMOVAL) {
            await db.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
            summary.removed += 1;
          } else {
            await db.pushSubscription
              .update({ where: { id: subscription.id }, data: { failureCount: nextFailures } })
              .catch(() => undefined);
          }
          log.warn("push delivery failed", { statusCode: statusCode ?? "unknown" });
        }
      }
    }),
  );

  return summary;
}
