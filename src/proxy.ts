import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Edge route guard (Next.js 16 `proxy` convention, formerly `middleware`).
 *
 * Deliberately minimal: checks session-cookie PRESENCE only — it does not
 * decode tokens or query the database (this file must stay edge-safe). Real
 * authorization (role/status checks) always happens server-side in layouts,
 * pages and server actions via src/lib/authorization.ts. A forged cookie gets
 * past the proxy but is rejected by `auth()` and `getCurrentUser()`.
 */

const SESSION_COOKIE_NAMES = [
  "authjs.session-token", // http (development)
  "__Secure-authjs.session-token", // https (production)
];

const PROTECTED_PREFIXES = ["/dashboard", "/admin", "/settings", "/learn", "/instructor"];

function hasSessionCookie(request: NextRequest): boolean {
  return SESSION_COOKIE_NAMES.some((name) => request.cookies.has(name));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const authenticated = hasSessionCookie(request);

  // Never cache auth-dependent responses.
  const headers = new Headers(request.headers);
  headers.set("x-nazbeen-auth-checked", "1");
  // Phase 15 — request correlation: stable id for log/audit joining. Privileged
  // actions store it on their audit entries; the response echoes it back.
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  headers.set("x-request-id", requestId);

  if (
    !authenticated &&
    PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  ) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(loginUrl);
    redirect.headers.set("x-request-id", requestId);
    return redirect;
  }

  // Note: signed-in users are NOT bounced away from /login, /register or
  // /forgot-password. Deciding "is this cookie valid?" would require decoding
  // the JWT here, and doing it on cookie presence alone creates a redirect
  // loop when the cookie is corrupt (login → dashboard → login …). Auth
  // pages render fine for signed-in users; the dashboard guard still
  // re-verifies every request server-side.
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("x-request-id", requestId);
  return response;
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/admin/:path*",
    "/settings/:path*",
    "/learn/:path*",
    "/instructor/:path*",
    "/login",
    "/register",
    "/forgot-password",
  ],
};
