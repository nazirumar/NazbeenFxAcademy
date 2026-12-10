import { db } from "@/lib/db";
import { jsonOk, jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { updateProfile } from "@/modules/users/service";

/** GET /api/me/profile — user identity + profile fields. */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const profile = await db.profile.findUnique({ where: { userId: user.id } });
  return jsonOk({
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified?.toISOString() ?? null,
    profile,
  });
}

/** PATCH /api/me/profile — update permitted profile fields (never role/status/email). */
export async function PATCH(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limit = await rateLimit(`profile:${user.id}`, API_RATE_LIMITS.profileMutate);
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

  const result = await updateProfile(user.id, parsed.body);
  return jsonResult(result);
}
