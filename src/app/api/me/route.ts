import { db } from "@/lib/db";
import { jsonOk, requireApiUser } from "@/lib/api";

/** GET /api/me — the signed-in user's safe profile summary. */
export async function GET(): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const [profile, preferences, unreadNotifications] = await Promise.all([
    db.profile.findUnique({
      where: { userId: user.id },
      select: { displayName: true, bio: true, timezone: true, preferredLanguage: true, country: true },
    }),
    db.userPreference.findUnique({ where: { userId: user.id } }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  return jsonOk({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified?.toISOString() ?? null,
    profile,
    preferences,
    unreadNotifications,
  });
}
