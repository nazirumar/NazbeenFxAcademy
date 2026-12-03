import { db } from "@/lib/db";
import { jsonOk, requireApiUser } from "@/lib/api";

/**
 * GET /api/me/notifications — the signed-in student's notifications.
 * Query: ?page=1&perPage=20&unread=1 (or ?take=8&unread=1 for the dropdown).
 */
export async function GET(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const url = new URL(request.url);
  const takeParam = url.searchParams.get("take");
  const unreadOnly = url.searchParams.get("unread") === "1";

  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const perPage = Math.min(50, Math.max(1, Number(url.searchParams.get("perPage") ?? "20") || 20));

  const where = { userId: user.id, ...(unreadOnly ? { readAt: null } : {}) };

  const [items, total, unreadCount] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      ...(takeParam ? { take: Math.min(20, Math.max(1, Number(takeParam) || 8)) } : { skip: (page - 1) * perPage, take: perPage }),
      select: { id: true, title: true, message: true, type: true, readAt: true, actionUrl: true, createdAt: true },
    }),
    db.notification.count({ where: { userId: user.id } }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  return jsonOk({ items, unreadCount, page, perPage, total });
}
