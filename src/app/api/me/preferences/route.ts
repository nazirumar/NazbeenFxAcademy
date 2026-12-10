import { jsonOk, jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { getOrCreatePreferences, updatePreferences } from "@/modules/users/service";

/** GET /api/me/preferences — current workspace preferences (created lazily). */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const preferences = await getOrCreatePreferences(user.id);
  return jsonOk(preferences);
}

/** PATCH /api/me/preferences — persist appearance, learning and notification settings. */
export async function PATCH(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limit = await rateLimit(`preferences:${user.id}`, API_RATE_LIMITS.preferencesMutate);
  if (!limit.allowed) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "RATE_LIMITED" as const,
        message: `Too many updates. Try again in ${limit.retryAfterSeconds} seconds.`,
      },
    });
  }

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const result = await updatePreferences(user.id, parsed.body);
  return jsonResult(result);
}
