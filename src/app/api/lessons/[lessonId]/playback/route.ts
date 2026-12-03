import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { playbackSchema } from "@/modules/courses/schemas";
import { resolveLessonAccess } from "@/modules/courses/access";
import { savePlaybackPosition } from "@/modules/courses/progress";

type Context = { params: Promise<{ lessonId: string }> };

/** POST /api/lessons/[lessonId]/playback — save resume position (clamped). */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { lessonId } = await context.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const body = playbackSchema.safeParse({ ...(parsed.body as object), lessonId });
  if (!body.success) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Invalid playback payload." } });
  }

  const access = await resolveLessonAccess(user, lessonId);
  if (!access.allowed) {
    return jsonResult({
      ok: false as const,
      error: { code: "FORBIDDEN" as const, message: `Lesson not accessible (${access.reason}).` },
    });
  }

  const result = await savePlaybackPosition(user.id, lessonId, body.data.seconds);
  return jsonResult(result);
}
