import { jsonServiceResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { openTradeSchema } from "@/modules/market-practice/schemas";
import { openReplayTrade } from "@/modules/market-practice/service";

/** POST /api/tools/market-replay/sessions/:id/trade — open a practice trade. */
export async function POST(request: Request, props: RouteContext<"/api/tools/market-replay/sessions/[id]/trade">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`market-replay:trade:${user.id}`, API_RATE_LIMITS.marketPractice);
  if (!limiter.allowed) {
    return jsonServiceResult({
      ok: false,
      code: "RATE_LIMITED",
      message: "You are trading too quickly — try again shortly.",
    });
  }

  const { id } = await props.params;
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const body = openTradeSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonServiceResult({
      ok: false,
      code: "VALIDATION",
      message: body.error.issues[0]?.message ?? "Invalid trade.",
    });
  }

  const result = await openReplayTrade({
    userId: user.id,
    sessionId: id,
    direction: body.data.direction,
    lots: body.data.lots,
    stopPips: body.data.stopPips,
    targetPips: body.data.targetPips,
  });
  return jsonServiceResult(result);
}
