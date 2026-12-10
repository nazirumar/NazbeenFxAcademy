import { jsonServiceResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { createDrill, listDrills } from "@/modules/market-practice/service";

/** GET /api/tools/market-lab/drills — the caller's recent drills. */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const drills = await listDrills(user.id);
  return jsonServiceResult({ ok: true, data: { drills } });
}

/** POST /api/tools/market-lab/drills — start a drill from a fresh candle snapshot. */
export async function POST(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`market-lab:create:${user.id}`, API_RATE_LIMITS.marketPractice);
  if (!limiter.allowed) {
    return jsonServiceResult({
      ok: false,
      code: "RATE_LIMITED",
      message: "You are starting drills too quickly — try again shortly.",
    });
  }

  const result = await createDrill(user.id);
  return jsonServiceResult(result, 201);
}
