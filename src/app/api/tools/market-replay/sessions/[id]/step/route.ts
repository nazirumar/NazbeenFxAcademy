import { jsonServiceResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { stepReplaySession } from "@/modules/market-practice/service";

/**
 * POST /api/tools/market-replay/sessions/:id/step — reveal the next bar and
 * resolve any stop/target hit. The stop is assumed to fill first when a bar
 * spans both (conservative), so results never overstate performance.
 */
export async function POST(_request: Request, props: RouteContext<"/api/tools/market-replay/sessions/[id]/step">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`market-replay:step:${user.id}`, API_RATE_LIMITS.marketPractice);
  if (!limiter.allowed) {
    return jsonServiceResult({
      ok: false,
      code: "RATE_LIMITED",
      message: "You are stepping too quickly — try again shortly.",
    });
  }

  const { id } = await props.params;
  const result = await stepReplaySession(user.id, id);
  return jsonServiceResult(result);
}
