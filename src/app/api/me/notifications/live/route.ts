import { db } from "@/lib/db";
import { jsonOk, requireApiUser } from "@/lib/api";
import {
  realtimeConfigured,
  sealNotificationsForUser,
  toLiveNotificationRow,
} from "@/lib/realtime";

/**
 * GET /api/me/notifications/live — a server-sealed live query for the signed-in
 * user's latest notifications, plus the same rows for first paint. When Neon
 * Realtime is not configured the response says so and the UI keeps its normal
 * fetch/poll behaviour.
 */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  if (!realtimeConfigured()) {
    return jsonOk({ configured: false, query: null, initialData: [] });
  }

  const [query, rows] = await Promise.all([
    sealNotificationsForUser(user.id),
    db.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        title: true,
        message: true,
        type: true,
        actionUrl: true,
        readAt: true,
        createdAt: true,
      },
    }),
  ]);

  return jsonOk({
    configured: true,
    query,
    initialData: rows.map(toLiveNotificationRow),
  });
}
