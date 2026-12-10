import { jsonServiceResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { predictionSchema } from "@/modules/market-practice/schemas";
import { submitPrediction } from "@/modules/market-practice/service";

/**
 * POST /api/tools/market-lab/drills/:id/predict — record a directional read.
 * The prediction is resolved against the next bar immediately on the server, so
 * the browser never has to be trusted with the outcome.
 */
export async function POST(request: Request, props: RouteContext<"/api/tools/market-lab/drills/[id]/predict">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`market-lab:predict:${user.id}`, API_RATE_LIMITS.marketPractice);
  if (!limiter.allowed) {
    return jsonServiceResult({
      ok: false,
      code: "RATE_LIMITED",
      message: "You are advancing too quickly — try again shortly.",
    });
  }

  const { id } = await props.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const body = predictionSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonServiceResult({
      ok: false,
      code: "VALIDATION",
      message: body.error.issues[0]?.message ?? "Invalid prediction.",
    });
  }

  const result = await submitPrediction({
    userId: user.id,
    drillId: id,
    direction: body.data.direction,
    note: body.data.note ?? null,
    atIndex: body.data.atIndex,
  });
  return jsonServiceResult(result);
}
