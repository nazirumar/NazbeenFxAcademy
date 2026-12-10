import { jsonServiceResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { closeReplayTrade } from "@/modules/market-practice/service";

/** POST /api/tools/market-replay/sessions/:id/close — close the open trade at the current bar close. */
export async function POST(_request: Request, props: RouteContext<"/api/tools/market-replay/sessions/[id]/close">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`market-replay:close:${user.id}`, API_RATE_LIMITS.marketPractice);
  if (!limiter.allowed) {
    return jsonServiceResult({
      ok: false,
      code: "RATE_LIMITED",
      message: "You are trading too quickly — try again shortly.",
    });
  }

  const { id } = await props.params;
  const result = await closeReplayTrade(user.id, id);
  return jsonServiceResult(result);
}
