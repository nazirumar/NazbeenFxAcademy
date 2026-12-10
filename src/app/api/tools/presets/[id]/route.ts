import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { deletePreset, getOwnedPreset, presetUpdateSchema, updatePreset } from "@/lib/presets";

/** GET /api/tools/presets/:id — load one owned preset. */
export async function GET(_request: Request, props: RouteContext<"/api/tools/presets/[id]">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const preset = await getOwnedPreset(user.id, id);
  if (!preset) {
    return jsonResult({ ok: false as const, error: { code: "NOT_FOUND" as const, message: "Preset not found." } }, 404);
  }
  return jsonResult({ ok: true as const, data: { preset } });
}

/** PATCH /api/tools/presets/:id — rename or replace settings (owned). */
export async function PATCH(request: Request, props: RouteContext<"/api/tools/presets/[id]">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const limiter = await rateLimit(`presets:update:${user.id}`, API_RATE_LIMITS.toolsPresets);
  if (!limiter.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Too many requests — try again shortly." } });
  }
  const { id } = await props.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const body = presetUpdateSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: body.error.issues[0]?.message ?? "Invalid preset." } });
  }
  const result = await updatePreset(user.id, id, body.data);
  return jsonResult(result);
}

/** DELETE /api/tools/presets/:id — delete an owned preset. */
export async function DELETE(_request: Request, props: RouteContext<"/api/tools/presets/[id]">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const result = await deletePreset(user.id, id);
  return jsonResult(result);
}
