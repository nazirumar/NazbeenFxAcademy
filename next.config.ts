import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// Neon Realtime is a browser WebSocket (wss://). Only the public URL is exposed
// to the client; the sealing secret stays server-side.
function realtimeConnectSource(): string | null {
  const raw = process.env.NEXT_PUBLIC_NEON_REALTIME_URL;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

const realtimeOrigin = realtimeConnectSource();

/**
 * Security headers applied to every response.
 *
 * CSP note: scripts/styles currently allow 'unsafe-inline' because Next.js
 * injects inline bootstrap scripts and the app does not yet produce nonces.
 * A nonce-based strict CSP is planned for the security-hardening phase —
 * see docs/security.md.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'" + (realtimeOrigin ? ` ${realtimeOrigin}` : ""),
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join("; "),
  },
];

if (!isDev) {
  securityHeaders.push({
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  });
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Phase 11: the E2E suite drives the dev server via http://127.0.0.1:3100;
  // Next 16 blocks "cross-origin" dev-resource and server-action requests for
  // hosts not listed here. Production is unaffected (this is a dev-only guard).
  allowedDevOrigins: ["127.0.0.1"],
  // Phase 02 renamed the public catalog route: /courses → /academy.
  // Phase 03 renamed the dashboard practice route: /dashboard/simulator →
  // /dashboard/market-replay.
  async redirects() {
    return [
      { source: "/courses", destination: "/academy", permanent: true },
      { source: "/dashboard/simulator", destination: "/dashboard/market-replay", permanent: true },
    ];
  },
  // Cache Components are disabled for Phase 01A: authenticated pages read the
  // JWT session and the database on every request, and wrapping every authed
  // route in Suspense would add complexity the foundation phase does not need.
  // Revisit when building public, cacheable marketing/course pages (roadmap).
  cacheComponents: false,
  // The certificate PDF route reads vendored font files at runtime; include
  // them in the server output trace for that route.
  outputFileTracingIncludes: {
    "/api/certificates/**": ["./src/assets/fonts/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // The service worker must never be served stale: a cached worker would
        // pin old caching/notification logic in browsers.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
