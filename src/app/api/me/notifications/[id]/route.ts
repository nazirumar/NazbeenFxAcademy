import { db } from "@/lib/db";
import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { markNotificationSchema } from "@/modules/auth/schemas";

type Context = { params: Promise<{ id: string }> };

/**
 * PATCH /api/me/notifications/[id] — mark one notification read/unread.
 * The where-clause includes userId: another student's notification id is
 * simply not found (404), never readable or writable.
 */
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limit = await rateLimit(`notif:${user.id}`, API_RATE_LIMITS.notificationMutate);
  if (!limit.allowed) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "RATE_LIMITED" as const,
        message: `Too many updates. Try again in ${limit.retryAfterSeconds} seconds.`,
      },
    });
  }

  const { id } = await context.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const body = markNotificationSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({
      ok: false as const,
      error: { code: "VALIDATION" as const, message: "Body must be { read: boolean }." },
    });
  }

  const existing = await db.notification.findFirst({ where: { id, userId: user.id } });
  if (!existing) {
    return jsonResult({
      ok: false as const,
      error: { code: "NOT_FOUND" as const, message: "Notification not found." },
    });
  }

  const updated = await db.notification.update({
    where: { id: existing.id },
    data: { readAt: body.data.read ? (existing.readAt ?? new Date()) : null },
    select: { id: true, readAt: true },
  });

  return jsonResult({ ok: true as const, data: updated });
}
