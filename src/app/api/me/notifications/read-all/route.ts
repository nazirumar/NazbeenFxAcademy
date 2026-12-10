import { db } from "@/lib/db";
import { jsonResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";

/** POST /api/me/notifications/read-all — mark every unread notification read. */
export async function POST(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limit = await rateLimit(`notif-all:${user.id}`, API_RATE_LIMITS.notificationMutate);
  if (!limit.allowed) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "RATE_LIMITED" as const,
        message: `Too many updates. Try again in ${limit.retryAfterSeconds} seconds.`,
      },
    });
  }

  const result = await db.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });

  return jsonResult({ ok: true as const, data: { updated: result.count } });
}
