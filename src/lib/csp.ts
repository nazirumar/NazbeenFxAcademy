/**
 * Content Security Policy builder.
 *
 * Kept as a pure function so the policy is testable without a request. The
 * proxy generates a per-request nonce, builds the header here, and sets it on
 * both the request (Next.js reads it to stamp its own inline scripts/styles)
 * and the response (the browser enforces it).
 *
 * Why nonces instead of `'unsafe-inline'` for scripts: an injected inline
 * script cannot guess the nonce, while Next.js stamps the nonce it reads from
 * the request header onto the framework scripts it emits. `'strict-dynamic'`
 * then lets those trusted scripts load the app's code-split chunks.
 *
 * Styles: React style attributes (progress bars, chart heights, …) cannot
 * carry a nonce — nonces only apply to elements. We therefore keep
 * `style-src-attr 'unsafe-inline'` and require a nonce (production) or allow
 * inline (development tooling) for style *elements*. This is the narrowest
 * trade-off that does not break the UI; script execution stays strict.
 */

export interface ContentSecurityPolicyOptions {
  /** Per-request base64 nonce. */
  nonce: string;
  isDev: boolean;
  /** Neon Realtime WebSocket origin, when configured. */
  realtimeOrigin?: string | null;
}

/** Embed hosts accepted by src/lib/media.ts (YouTube uses the nocookie host). */
const FRAME_SOURCES = [
  "https://www.youtube-nocookie.com",
  "https://www.youtube.com",
  "https://player.vimeo.com",
] as const;

export function buildContentSecurityPolicy({
  nonce,
  isDev,
  realtimeOrigin,
}: ContentSecurityPolicyOptions): string {
  const scriptSrc = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (isDev) scriptSrc.push("'unsafe-eval'");

  // Development tooling injects style elements without a nonce; production
  // requires the request nonce. Attribute styles are allowed in both.
  const styleElem = isDev
    ? ["'self'", "'unsafe-inline'"]
    : ["'self'", `'nonce-${nonce}'`];

  const connectSrc = ["'self'"];
  if (realtimeOrigin) connectSrc.push(realtimeOrigin);
  if (isDev) connectSrc.push("ws:", "wss:");

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    `style-src ${isDev ? "'self' 'unsafe-inline'" : "'self'"}`,
    `style-src-elem ${styleElem.join(" ")}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "media-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    `frame-src ${FRAME_SOURCES.join(" ")}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ];

  // Only meaningful over HTTPS; on the local dev server it would rewrite
  // http subresource URLs to https and break the page.
  if (!isDev) directives.push("upgrade-insecure-requests");

  return directives.join("; ");
}

/** Extracts the WebSocket origin from NEXT_PUBLIC_NEON_REALTIME_URL. */
export function realtimeConnectOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}
