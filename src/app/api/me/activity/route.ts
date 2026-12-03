import { db } from "@/lib/db";
import { jsonOk, requireApiUser } from "@/lib/api";

/**
 * GET /api/me/activity — the signed-in student's learning activity feed.
 * Query: ?page=1&perPage=20 (capped at 50).
 */
export async function GET(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const perPage = Math.min(50, Math.max(1, Number(url.searchParams.get("perPage") ?? "20") || 20));

  const [items, total] = await Promise.all([
    db.studentActivity.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
      select: {
        id: true,
        activityType: true,
        description: true,
        relatedEntityId: true,
        createdAt: true,
      },
    }),
    db.studentActivity.count({ where: { userId: user.id } }),
  ]);

  return jsonOk({ items, page, perPage, total });
}
