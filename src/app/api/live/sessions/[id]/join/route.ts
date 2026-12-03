import { requireApiUser } from "@/lib/api";
import { db } from "@/lib/db";
import { canAccessSessionContent, canViewSession, type AccessSession } from "@/modules/live/access";
import { deriveSessionState } from "@/modules/live/lifecycle";
import { resolveJoin } from "@/modules/live/providers";

/**
 * Secure join endpoint (Phase 11) — the ONLY place the meeting URL leaves
 * the server. Every request re-validates authentication, visibility,
 * participation and the live window server-side, then redirects. The URL is
 * never rendered into any page source and is never logged.
 */
export async function GET(_request: Request, props: RouteContext<"/api/live/sessions/[id]/join">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;

  const session = await db.liveSession.findUnique({
    where: { id },
    select: { id: true, slug: true, status: true, visibility: true, startsAt: true, endsAt: true, joinWindowMinutes: true, courseId: true, createdById: true },
  });
  if (!session) {
    return Response.redirect(new URL("/dashboard/live", process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"), 302);
  }
  const view = await canViewSession(user, session as AccessSession);
  if (!view.allowed) {
    return redirectToSessionDenied(session.slug);
  }
  const state = deriveSessionState(session, new Date());
  if (!state.joinable) {
    return Response.redirect(new URL(`/dashboard/live/${session.slug}`, appUrl()), 302);
  }
  const content = await canAccessSessionContent(user, session as AccessSession);
  if (!content.allowed) {
    return redirectToSessionDenied(session.slug);
  }
  const join = await resolveJoin(session.id);
  if (!join.ok) {
    return Response.redirect(new URL(`/dashboard/live/${session.slug}`, appUrl()), 302);
  }
  // REDIRECT mode: hand off to the provider. EMBED mode: back to the session
  // page which re-checks access and renders the allowlisted iframe.
  const target = join.data.mode === "EMBED" ? `/dashboard/live/${session.slug}?embed=1` : join.data.url;
  return Response.redirect(new URL(target, appUrl()), 302);
}

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

function redirectToSessionDenied(slug: string): Response {
  return Response.redirect(new URL(`/dashboard/live/${slug}`, appUrl()), 302);
}
