import { jsonServiceResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { createReplaySession, listReplaySessions } from "@/modules/market-practice/service";

/** GET /api/tools/market-replay/sessions — the caller's recent replay sessions. */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const sessions = await listReplaySessions(user.id);
  return jsonServiceResult({ ok: true, data: { sessions } });
}

/** POST /api/tools/market-replay/sessions — start a session from a frozen snapshot. */
export async function POST(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`market-replay:create:${user.id}`, API_RATE_LIMITS.marketPractice);
  if (!limiter.allowed) {
    return jsonServiceResult({
      ok: false,
      code: "RATE_LIMITED",
      message: "You are starting sessions too quickly — try again shortly.",
    });
  }

  const result = await createReplaySession(user.id);
  return jsonServiceResult(result, 201);
}
