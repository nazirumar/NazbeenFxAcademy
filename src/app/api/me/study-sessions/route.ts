import { db } from "@/lib/db";
import { jsonOk, jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { recordStudySession } from "@/modules/study/service";

/**
 * GET  /api/me/study-sessions — recent tracked study sessions (last 14 days).
 * POST /api/me/study-sessions — report a tracked chunk (server-clamped,
 * capped at 8 h/day; see modules/study/service.ts for anti-inflation rules).
 */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - 13);

  const items = await db.studySession.findMany({
    where: { userId: user.id, startedAt: { gte: since } },
    orderBy: { startedAt: "desc" },
    take: 100,
    select: { id: true, startedAt: true, endedAt: true, durationSeconds: true, relatedCourseId: true },
  });

  return jsonOk(items);
}

export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const result = await recordStudySession(user.id, parsed.body);
  return jsonResult(result, 201);
}
