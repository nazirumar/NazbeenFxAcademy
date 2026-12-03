import { jsonOk, jsonResult, requireApiUser } from "@/lib/api";
import { startQuizAttempt } from "@/modules/courses/grading";

type Context = { params: Promise<{ quizId: string }> };

/**
 * POST /api/quizzes/[quizId]/attempts — start (or resume) an attempt.
 * Questions are returned WITHOUT the answer key; attempt limits, time limits
 * and enrollment are enforced server-side.
 */
export async function POST(_request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { quizId } = await context.params;
  const result = await startQuizAttempt(user.id, quizId);
  return jsonResult(result, 201);
}

/** GET /api/quizzes/[quizId]/attempts — the student's own attempt history. */
export async function GET(_request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { quizId } = await context.params;
  const db = (await import("@/lib/db")).db;
  const attempts = await db.quizAttempt.findMany({
    where: { quizId, userId: user.id, status: { in: ["SUBMITTED", "GRADED"] } },
    orderBy: { startedAt: "desc" },
    select: { id: true, scorePercent: true, passed: true, status: true, startedAt: true, submittedAt: true },
    take: 20,
  });
  return jsonOk(attempts);
}
