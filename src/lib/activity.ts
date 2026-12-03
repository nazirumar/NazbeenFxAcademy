import "server-only";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import type { ActivityType } from "@/lib/activity-types";
import type { Prisma } from "@prisma/client";

/**
 * Learning-activity recorder. Every entry in the dashboard activity feed
 * comes from a real server-side event — nothing is seeded or synthesized.
 */

const log = logger.child("activity");

export interface ActivityInput {
  userId: string;
  activityType: ActivityType;
  description?: string;
  metadata?: Prisma.InputJsonValue;
  relatedEntityId?: string;
}

export async function recordActivity(input: ActivityInput): Promise<void> {
  try {
    await db.studentActivity.create({
      data: {
        userId: input.userId,
        activityType: input.activityType,
        description: input.description,
        metadata: input.metadata,
        relatedEntityId: input.relatedEntityId,
      },
    });
  } catch (error) {
    // Activity tracking is best-effort observability: never break the
    // primary action because the feed write failed.
    log.error("failed to record activity", { type: input.activityType, error: String(error) });
  }
}
