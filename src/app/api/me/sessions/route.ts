import { jsonOk, jsonResult, requireApiUser } from "@/lib/api";
import { db } from "@/lib/db";

/**
 * GET /api/me/sessions — session overview for the Security settings section.
 *
 * JWT sessions are not enumerable server-side (there is no session table to
 * list), so this returns the current session facts plus an honest limitation
 * note. Revocation is available via POST /api/me/sessions/revoke-others.
 */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  return jsonOk({
    current: {
      signedInAs: user.email,
      strategy: "jwt",
    },
    limitation:
      "Sessions use signed JWT tokens, so individual other-device sessions cannot be listed or revoked one by one. Use “sign out everywhere” to invalidate all sessions (including this one).",
  });
}

/** POST /api/me/sessions/revoke-others — invalidates ALL sessions (JWT). */
export async function POST(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  await db.user.update({
    where: { id: user.id },
    data: { sessionVersion: { increment: 1 } },
  });

  return jsonResult({
    ok: true as const,
    data: {
      revoked: true,
      note: "All sessions were signed out, including this one. Sign in again to continue.",
    },
  });
}
