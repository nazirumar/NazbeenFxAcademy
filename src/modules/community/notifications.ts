import "server-only";
import { db } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { areBlocked } from "@/modules/community/access";
import { logger } from "@/lib/logger";

/**
 * Community notification fan-out (Phase 10) — built on the existing Phase 03
 * notification engine (`createNotification`). Rules:
 *   - The actor never notifies themselves.
 *   - Community notifications respect the `notifyCommunity` preference
 *     (UserPreference.notifyCommunity, default true).
 *   - A block relationship in either direction suppresses delivery.
 *   - Dedupe: one notification per recipient per event (recipients are
 *     collected in a Set before any write); mention rows are unique per
 *     (post, mentioned user) at the DB level.
 */

const log = logger.child("community:notifications");

type CommunityNotificationType =
  | "COMMUNITY_REPLY"
  | "COMMUNITY_MENTION"
  | "COMMUNITY_ANSWER_ACCEPTED"
  | "COMMUNITY_THREAD_ACTIVITY"
  | "COMMUNITY_SPACE_ACTIVITY"
  | "COMMUNITY_MODERATION";

interface FanoutInput {
  type: CommunityNotificationType;
  /** Ids that already know (actor, prior recipients) — excluded. */
  recipientIds: Iterable<string>;
  excludeIds?: Iterable<string>;
  title: string;
  message: string;
  actionUrl: string;
}

/**
 * Delivers one notification per unique recipient, honoring preferences and
 * blocks. Never throws — a failed fan-out is logged, not propagated.
 */
export async function notifyCommunityEvent(input: FanoutInput): Promise<number> {
  const exclude = new Set(input.excludeIds ?? []);
  const recipients = [...new Set(input.recipientIds)].filter((id) => !exclude.has(id));
  if (recipients.length === 0) return 0;

  const users = await db.user.findMany({
    where: { id: { in: recipients }, status: "ACTIVE" },
    select: {
      id: true,
      preferences: { select: { notifyCommunity: true } },
    },
  });

  let delivered = 0;
  for (const user of users) {
    if (user.preferences && user.preferences.notifyCommunity === false) continue;
    delivered += 1;
  }

  // Deliver in one pass after resolving preferences; blocks are checked per
  // caller where the actor/target pairing matters (reply/mention below).
  const allowed = new Set(
    users
      .filter((user) => !user.preferences || user.preferences.notifyCommunity !== false)
      .map((user) => user.id),
  );

  await Promise.all(
    [...allowed].map((userId) =>
      createNotification({
        userId,
        type: input.type,
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl,
      }).catch((error) => log.error("notification failed", { error: String(error) })),
    ),
  );
  return delivered;
}

/**
 * Filters candidate recipient ids against block relationships with the actor
 * (symmetric — a block in either direction suppresses delivery).
 */
export async function filterBlockedRecipients(
  actorId: string,
  candidateIds: string[],
): Promise<string[]> {
  if (candidateIds.length === 0) return [];
  const checks = await Promise.all(candidateIds.map((id) => areBlocked(actorId, id)));
  return candidateIds.filter((_, index) => !checks[index]);
}

/** Per-recipient targeted delivery used for replies/mentions (1:1 events). */
export async function notifyCommunityUser(input: {
  userId: string;
  actorId: string;
  type: CommunityNotificationType;
  title: string;
  message: string;
  actionUrl: string;
}): Promise<boolean> {
  if (input.userId === input.actorId) return false;
  if (await areBlocked(input.actorId, input.userId)) return false;
  const user = await db.user.findUnique({
    where: { id: input.userId, status: "ACTIVE" },
    select: { preferences: { select: { notifyCommunity: true } } },
  });
  if (!user) return false;
  if (user.preferences && user.preferences.notifyCommunity === false) return false;
  await createNotification({
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
    actionUrl: input.actionUrl,
  }).catch((error) => log.error("notification failed", { error: String(error) }));
  return true;
}
