import "server-only";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { NotificationType } from "@prisma/client";

/**
 * Notification creation helpers. Notifications are only written for real
 * events — there is no seeding of fake notification data anywhere.
 *
 * Course/lesson notification types exist in the enum for the future course
 * engine; Phase 03 produces WELCOME, SECURITY_ALERT and LEARNING_GOALS
 * notifications only.
 */

const log = logger.child("notifications");

export type NotificationInput = {
  userId: string;
  title: string;
  message: string;
  // The full Prisma NotificationType enum — Phase 10 adds community types.
  type: NotificationType;
  actionUrl?: string;
};

export async function createNotification(input: NotificationInput): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId: input.userId,
        title: input.title,
        message: input.message,
        type: input.type,
        actionUrl: input.actionUrl,
      },
    });
  } catch (error) {
    log.error("failed to create notification", { error: String(error) });
  }
}
