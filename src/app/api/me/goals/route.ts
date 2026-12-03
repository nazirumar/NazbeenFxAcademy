import { jsonOk, jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { createGoal, listGoals } from "@/modules/goals/service";

/** GET /api/me/goals — the signed-in student's learning goals. */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const goals = await listGoals(user.id);
  return jsonOk(goals);
}

/** POST /api/me/goals — create a learning goal. */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const result = await createGoal(user.id, parsed.body);
  return jsonResult(result, 201);
}
