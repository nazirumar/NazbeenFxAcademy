import "server-only";
import { createRealtime, rawSql } from "@neon/realtime/server";
import type { LiveNotificationRow } from "@/types/realtime";

/**
 * Neon Realtime (server side).
 *
 * Live queries are defined and sealed on the server, with the authenticated
 * user's id bound as a query parameter, so the browser receives a short-lived
 * capability for exactly that user's rows — never a general database handle.
 * The secret never leaves the server; only NEXT_PUBLIC_NEON_REALTIME_URL is
 * exposed to the browser.
 */

export type { LiveNotificationRow };

export function realtimeConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.NEON_REALTIME_SECRET && env.NEON_REALTIME_URL);
}

function databaseName(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) return "neondb";
  try {
    return new URL(raw).pathname.replace(/^\//, "") || "neondb";
  } catch {
    return "neondb";
  }
}

let cached: ReturnType<typeof createRealtime> | null = null;

function getRealtime(): ReturnType<typeof createRealtime> | null {
  const secret = process.env.NEON_REALTIME_SECRET;
  if (!secret) return null;
  cached ??= createRealtime({ secret, db: databaseName() });
  return cached;
}

/**
 * Seals "the latest 8 notifications for this user". Timestamps are cast to
 * text so the initial (Prisma/JSON) rows and live rows share one exact shape.
 */
export async function sealNotificationsForUser(userId: string) {
  const realtime = getRealtime();
  if (!realtime) return null;
  const query = rawSql<LiveNotificationRow>(
    `select id, title, message, type,
            "actionUrl" as action_url,
            "readAt"::text as read_at,
            "createdAt"::text as created_at
       from "notifications"
      where "userId" = $1
      order by "createdAt" desc
      limit 8`,
    [userId],
  );
  return realtime.seal({ query });
}

/** Shape shared by the sealed query and the initial HTTP rows. */
export function toLiveNotificationRow(row: {
  id: string;
  title: string;
  message: string;
  type: string;
  actionUrl: string | null;
  readAt: Date | null;
  createdAt: Date;
}): LiveNotificationRow {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    type: row.type,
    action_url: row.actionUrl,
    read_at: row.readAt ? row.readAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
  };
}
