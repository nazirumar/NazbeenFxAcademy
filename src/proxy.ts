import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { buildContentSecurityPolicy, realtimeConnectOrigin } from "@/lib/csp";
import { hasSessionCookie } from "@/lib/session-cookie";

/**
 * Edge route guard (Next.js 16 `proxy` convention, formerly `middleware`) and
 * per-request Content Security Policy.
 *
 * Authorization stays minimal: this file checks session-cookie PRESENCE only —
 * it does not decode tokens or query the database. Real authorization
 * (role/status checks) always happens server-side in layouts, pages and server
 * actions via src/lib/authorization.ts. A forged cookie gets past the proxy but
 * is rejected by `auth()` and `getCurrentUser()`.
 *
 * Every session-cookie variant counts (http/https and Auth.js's chunked
 * `.0/.1/…` names), otherwise a signed-in user with a large token would be
 * redirected to /login by the guard even though the session is valid.
 *
 * CSP: a fresh nonce is generated per page request. Next.js reads the policy
 * from the request headers and stamps the nonce onto the inline scripts and
 * styles it emits; the response header is what the browser enforces. Static
 * assets and API routes are excluded by the matcher (they are not HTML).
 */

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/admin",
  "/community",
  "/settings",
  "/learn",
  "/instructor",
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const authenticated = hasSessionCookie(request.cookies);

  const nonce = btoa(crypto.randomUUID());
  const contentSecurityPolicy = buildContentSecurityPolicy({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    realtimeOrigin: realtimeConnectOrigin(process.env.NEXT_PUBLIC_NEON_REALTIME_URL),
  });

  // Never cache auth-dependent responses.
  const headers = new Headers(request.headers);
  headers.set("x-nazbeen-auth-checked", "1");
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", contentSecurityPolicy);
  // The server guards read this to send a signed-out user back to the page
  // they actually asked for (not the dashboard), so a redirect to /login no
  // longer loses their destination.
  headers.set("x-nazbeen-pathname", `${pathname}${request.nextUrl.search}`);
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
    redirect.headers.set("content-security-policy", contentSecurityPolicy);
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
  response.headers.set("content-security-policy", contentSecurityPolicy);
  return response;
}

export const config = {
  matcher: [
    /*
     * Every page request, excluding:
     * - /api (JSON, no HTML)
     * - /_next (build assets, images)
     * - favicon.ico
     * - any path with a file extension (public assets, sw.js, robots.txt,
     *   sitemap.xml, manifest.webmanifest)
     * Prefetches are skipped: they do not render a document that a nonce
     * would protect, and the real navigation request generates its own.
     */
    {
      source: "/((?!api|_next|favicon.ico|.*\\..*).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
