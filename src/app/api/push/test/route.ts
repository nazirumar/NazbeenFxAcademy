import { jsonResult, requireApiUser } from "@/lib/api";
import { getPushConfiguration, sendPushToUser } from "@/lib/push";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";

/**
 * POST — send one test push to this user's subscribed devices.
 *
 * Uses the transactional type so category mutes cannot make the test silently
 * do nothing. The response reports real delivery counts; an empty device list
 * is a truthful "nothing subscribed", never a fake success banner.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  if (!getPushConfiguration().configured) {
    return jsonResult(
      {
        ok: false as const,
        error: {
          code: "PROVIDER_ERROR" as const,
          message: "Web push is not configured on this deployment.",
        },
      },
      502,
    );
  }

  const limiter = await rateLimit(`push:test:${user.id}`, API_RATE_LIMITS.pushTest);
  if (!limiter.allowed) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "RATE_LIMITED" as const,
        message: "Test notifications are limited (5 per hour).",
      },
    });
  }

  const summary = await sendPushToUser(
    user.id,
    {
      title: "Nazbeen Academy test notification",
      body: "Push notifications are working on this device.",
      url: "/dashboard/settings",
    },
    "SECURITY_ALERT",
  );

  return jsonResult({ ok: true as const, data: summary });
}
