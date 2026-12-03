import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { submitQuizSchema } from "@/modules/courses/schemas";
import { submitQuizAttempt } from "@/modules/courses/grading";

type Context = { params: Promise<{ attemptId: string }> };

/**
 * POST /api/quiz-attempts/[attemptId] — submit answers. Grading happens on
 * the server inside a transaction; the answer key is revealed only when the
 * quiz's visibility rules allow it.
 */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { attemptId } = await context.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const body = submitQuizSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({
      ok: false as const,
      error: { code: "VALIDATION" as const, message: "Invalid submission payload." },
    });
  }

  const result = await submitQuizAttempt(user.id, attemptId, body.data);
  return jsonResult(result);
}
