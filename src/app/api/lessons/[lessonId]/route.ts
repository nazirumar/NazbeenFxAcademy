import { jsonOk, jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { completeLessonSchema } from "@/modules/courses/schemas";
import { completeLesson } from "@/modules/courses/progress";
import { resolveLessonAccess } from "@/modules/courses/access";

type Context = { params: Promise<{ lessonId: string }> };

/**
 * POST /api/lessons/[lessonId]/complete — record the signed-in student's
 * lesson completion. Access, enrollment, prerequisites, deduplication and
 * progress recomputation are all enforced server-side.
 */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { lessonId } = await context.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const body = completeLessonSchema.safeParse({ ...(parsed.body as object), lessonId });
  if (!body.success) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Invalid lesson id." } });
  }

  const access = await resolveLessonAccess(user, lessonId);
  if (!access.allowed) {
    return jsonResult({
      ok: false as const,
      error: { code: "FORBIDDEN" as const, message: `Lesson not accessible (${access.reason}).` },
    });
  }

  const result = await completeLesson(user.id, lessonId);
  return jsonResult(result);
}

/** GET /api/lessons/[lessonId] — access-checked lesson facts (no content body). */
export async function GET(_request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { lessonId } = await context.params;
  const access = await resolveLessonAccess(user, lessonId);
  if (!access.allowed) {
    return jsonResult({
      ok: false as const,
      error: { code: "FORBIDDEN" as const, message: `Lesson not accessible (${access.reason}).` },
    });
  }
  return jsonOk({ lessonId: access.lesson.id, type: access.lesson.type, courseSlug: access.lesson.courseSlug });
}
