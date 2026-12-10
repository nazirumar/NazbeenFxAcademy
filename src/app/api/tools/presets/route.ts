import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { createPreset, listPresets, presetCreateSchema, type CalculatorType } from "@/lib/presets";

/** GET /api/tools/presets — the caller's own presets (optionally by type). */
export async function GET(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const url = new URL(request.url);
  const calculatorType = url.searchParams.get("calculatorType") ?? undefined;
  const presets = await listPresets(
    user.id,
    calculatorType && ["POSITION_SIZE", "PIP_CALCULATOR", "RISK_REWARD"].includes(calculatorType)
      ? (calculatorType as CalculatorType)
      : undefined,
  );
  return jsonResult({ ok: true as const, data: { presets } });
}

/** POST /api/tools/presets — create a preset (validated, owned). */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`presets:create:${user.id}`, API_RATE_LIMITS.toolsPresets);
  if (!limiter.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Too many requests — try again shortly." } });
  }

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const body = presetCreateSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: body.error.issues[0]?.message ?? "Invalid preset." } });
  }
  const result = await createPreset(user.id, body.data);
  return jsonResult(result);
}
