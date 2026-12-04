import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";

/**
 * Neon Managed Auth (Better Auth) server instance.
 *
 * This is an additional identity surface, not the app's session system:
 * application sign-in/roles remain Auth.js + Prisma (src/lib/auth.ts). The
 * instance exists so `/api/auth/*` can proxy Managed Auth and server code can
 * call `neonAuth.getSession()` when a Neon identity is explicitly needed.
 *
 * When the branch was not provisioned with Auth, the export is `null` and the
 * route reports an honest 503 instead of failing at import time.
 */

const baseUrl = process.env.NEON_AUTH_BASE_URL;
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;

export const neonAuth =
  baseUrl && cookieSecret ? createNeonAuth({ baseUrl, cookies: { secret: cookieSecret } }) : null;

export const neonAuthConfigured = neonAuth !== null;
