import { jsonResult, requireApiUser } from "@/lib/api";
import { db } from "@/lib/db";
import { adminAdjustXp } from "@/modules/learning/xp";

/** POST — admin XP adjustment (audited; service enforces ADMIN role). */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const body = (await request.json().catch(() => null)) as { email?: string; points?: number; reason?: string } | null;
  if (!body?.email || typeof body.points !== "number" || !body.reason) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "email, points and reason are required." } });
  }
  const target = await db.user.findUnique({ where: { email: body.email.toLowerCase() }, select: { id: true } });
  if (!target) {
    return jsonResult({ ok: false as const, error: { code: "NOT_FOUND" as const, message: "Member not found." } }, 404);
  }
  const result = await adminAdjustXp({ actor: user, userId: target.id, points: Math.trunc(body.points), reason: body.reason });
  if (!result.ok) {
    return jsonResult({ ok: false as const, error: { code: result.code, message: result.message } }, result.code === "FORBIDDEN" ? 403 : 400);
  }
  return jsonResult({ ok: true as const, data: { points: result.data.points } });
}
