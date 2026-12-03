import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { deleteGoal, updateGoal } from "@/modules/goals/service";

type Context = { params: Promise<{ id: string }> };

/** PATCH /api/me/goals/[id] — edit a goal or mark it complete/archived. */
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { id } = await context.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const result = await updateGoal(user.id, id, parsed.body);
  return jsonResult(result);
}

/** DELETE /api/me/goals/[id] — remove a goal (user-scoped). */
export async function DELETE(_request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { id } = await context.params;
  const result = await deleteGoal(user.id, id);
  return jsonResult(result);
}
