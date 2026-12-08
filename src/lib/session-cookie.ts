/**
 * Session-cookie recognition shared by the edge guard (`src/proxy.ts`) and the
 * server-side guards (`src/lib/authorization.ts`).
 *
 * Pure and edge-safe: no Node APIs, no `server-only`, no imports.
 *
 * Auth.js names the session cookie `authjs.session-token` over HTTP and
 * `__Secure-authjs.session-token` over HTTPS. When the encoded JWT exceeds the
 * browser cookie size limit, `@auth/core` splits it into numbered chunks
 * (`…session-token.0`, `.1`, …) instead of writing one cookie. A guard that
 * only knows the exact base names would treat a perfectly valid signed-in
 * request as anonymous and bounce the user to /login — so every variant counts.
 */

export const SESSION_COOKIE_BASE_NAMES = [
  "authjs.session-token", // http (development, or production over plain http)
  "__Secure-authjs.session-token", // https (production)
] as const;

/** `authjs.session-token`, `__Secure-authjs.session-token`, and their `.0/.1/…` chunks. */
const SESSION_COOKIE_PATTERN = /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?$/;

export interface CookieJar {
  getAll(): readonly { name: string }[];
}

/** True for the base session cookie and every chunked variant of it. */
export function isSessionCookieName(name: string): boolean {
  return SESSION_COOKIE_PATTERN.test(name);
}

/**
 * Whether session cookies should carry the `Secure` flag (and the `__Secure-`
 * name prefix).
 *
 * A production build served over plain HTTP — a LAN IP such as
 * `http://192.168.x.x:3000`, for example — must NOT use Secure cookies: the
 * browser silently discards them, so sign-in appears to work and then every
 * guarded page bounces to /login. `AUTH_URL`, when set, describes the real
 * public origin; otherwise fall back to the build-time environment.
 */
export function shouldUseSecureCookies(
  authUrl: string | undefined,
  nodeEnv: string | undefined,
): boolean {
  if (authUrl) return authUrl.startsWith("https://");
  return nodeEnv === "production";
}

/**
 * True when at least one session cookie (whole or chunked) was sent with the
 * request. Presence is all this answers — the token itself is never decoded
 * here; real verification happens in `auth()` / `getCurrentUser()`.
 */
export function hasSessionCookie(jar: CookieJar): boolean {
  return jar.getAll().some((cookie) => isSessionCookieName(cookie.name));
}
