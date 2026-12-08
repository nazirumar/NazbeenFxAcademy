import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasSessionCookie } from "@/lib/session-cookie";
import {
  canManageTarget,
  hasMinimumRole,
  hasPermission,
  isAdmin as isAdminRole,
  type Permission,
  type Role,
} from "@/modules/auth/roles";
import { isSuperuserEmail } from "@/modules/auth/superuser";
import type { SessionUser } from "@/types/auth";

export type { SessionUser };

/**
 * Server-side authorization guards (Data Access Layer pattern).
 *
 * - `getCurrentUser` re-reads role/status from the database on every request,
 *   so role changes or suspensions take effect immediately.
 * - Page/layout guards redirect; API routes use `getCurrentUser` and return
 *   401/403 responses themselves.
 * - NEVER authorize based on frontend state: every guard runs on the server.
 */

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  if (!session?.user?.id) return null;

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      role: true,
      status: true,
      emailVerified: true,
      createdAt: true,
    },
  });

  if (!user || user.status !== "ACTIVE") return null;

  // Owner accounts are always SUPER_ADMIN. Verification is required so an
  // attacker cannot pre-register an owner address and inherit the role.
  if (user.emailVerified && isSuperuserEmail(user.email)) {
    return { ...user, role: "SUPER_ADMIN" };
  }

  return user;
});

/**
 * Destination to return to after signing in. Prefers the path the proxy
 * recorded for this request (`x-nazbeen-pathname`) so a user who deep-links
 * into a protected page lands back there instead of on the dashboard. Only
 * same-origin relative paths are accepted — never a protocol-relative URL.
 */
async function resolveCallbackUrl(fallback: string | undefined): Promise<string> {
  try {
    const requestHeaders = await headers();
    const pathname = requestHeaders.get("x-nazbeen-pathname");
    if (pathname && pathname.startsWith("/") && !pathname.startsWith("//")) {
      return pathname;
    }
  } catch {
    // No request scope (static rendering): use the caller's fallback.
  }
  return fallback ?? "/dashboard";
}

export async function requireAuthenticatedUser(callbackUrl?: string): Promise<SessionUser> {
  // Read this BEFORE `getCurrentUser()`: Auth.js clears the session cookies
  // when it rejects a token, and we still want to know that the browser
  // arrived here signed-in (so /login can explain the sign-out).
  let arrivedWithSessionCookie = false;
  try {
    arrivedWithSessionCookie = hasSessionCookie(await cookies());
  } catch {
    // Cookie store unavailable: treat as a plain signed-out visit.
  }

  const user = await getCurrentUser();
  if (!user) {
    const params = new URLSearchParams({ callbackUrl: await resolveCallbackUrl(callbackUrl) });
    if (arrivedWithSessionCookie) params.set("reason", "session");
    redirect(`/login?${params.toString()}`);
  }
  return user;
}

/** Requires the subject's role to be at or above `minimumRole` in the hierarchy. */
export async function requireMinimumRole(
  minimumRole: Role,
  callbackUrl?: string,
): Promise<SessionUser> {
  const user = await requireAuthenticatedUser(callbackUrl);
  if (!hasMinimumRole(user, minimumRole)) {
    redirect("/access-denied");
  }
  return user;
}

/** Exact role match (rarely needed; prefer requireMinimumRole/requirePermission). */
export async function requireRole(role: Role, callbackUrl?: string): Promise<SessionUser> {
  const user = await requireAuthenticatedUser(callbackUrl);
  if (user.role !== role) {
    redirect("/access-denied");
  }
  return user;
}

export async function requirePermission(
  permission: Permission,
  callbackUrl?: string,
): Promise<SessionUser> {
  const user = await requireAuthenticatedUser(callbackUrl);
  if (!hasPermission(user, permission)) {
    redirect("/access-denied");
  }
  return user;
}

/** True when the user's role is ADMIN or SUPER_ADMIN. */
export function isAdmin(user: SessionUser | null | undefined): boolean {
  return isAdminRole(user);
}

/**
 * Server-side evaluation of user-management rules: loads the target from the
 * database (never trusting client-provided roles) and applies
 * `canManageTarget` (actor outranks target, never self). Role assignment
 * additionally requires the `users:promote` permission — callers check that
 * with `hasPermission`/`requirePermission`.
 */
export async function canManageUser(actor: SessionUser, targetId: string): Promise<boolean> {
  const target = await db.user.findUnique({
    where: { id: targetId },
    select: { id: true, role: true },
  });
  if (!target) return false;
  return canManageTarget(actor, { id: target.id, role: target.role });
}
