/**
 * Role & permission model (pure module — safe to import on client and server,
 * and directly unit-testable). Server-side enforcement lives in
 * src/lib/authorization.ts; this module only defines the model.
 *
 * Role hierarchy (ascending):
 *   STUDENT < MEMBER < MENTOR < INSTRUCTOR < MODERATOR < ADMIN < SUPER_ADMIN
 *
 * Permissions are explicit allow-lists rather than pure rank checks so that,
 * for example, an INSTRUCTOR (rank 3) can manage courses but can never reach
 * admin-area permissions.
 */

export const ROLES = [
  "STUDENT",
  "MEMBER",
  "MENTOR",
  "INSTRUCTOR",
  "MODERATOR",
  "ADMIN",
  "SUPER_ADMIN",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_RANK: Record<Role, number> = {
  STUDENT: 0,
  MEMBER: 1,
  MENTOR: 2,
  INSTRUCTOR: 3,
  MODERATOR: 4,
  ADMIN: 5,
  SUPER_ADMIN: 6,
};

export const ROLE_LABELS: Record<Role, string> = {
  STUDENT: "Student",
  MEMBER: "Member",
  MENTOR: "Mentor",
  INSTRUCTOR: "Instructor",
  MODERATOR: "Moderator",
  ADMIN: "Admin",
  SUPER_ADMIN: "Super Admin",
};

/**
 * Permission catalogue. Values are the exact roles allowed; SUPER_ADMIN is
 * always allowed implicitly (checked in hasPermission).
 */
export const PERMISSIONS = {
  "platform:access": ["ADMIN", "SUPER_ADMIN"],
  "platform:settings": ["ADMIN", "SUPER_ADMIN"],
  "students:manage": ["MODERATOR", "ADMIN", "SUPER_ADMIN"],
  "courses:manage": ["INSTRUCTOR", "ADMIN", "SUPER_ADMIN"],
  "learning-paths:manage": ["INSTRUCTOR", "ADMIN", "SUPER_ADMIN"],
  "community:moderate": ["MODERATOR", "ADMIN", "SUPER_ADMIN"],
  "live:manage": ["INSTRUCTOR", "ADMIN", "SUPER_ADMIN"],
  "payments:read": ["ADMIN", "SUPER_ADMIN"],
  "audit-logs:read": ["ADMIN", "SUPER_ADMIN"],
  "users:promote": ["SUPER_ADMIN"],
  // Phase 13 — instructor & mentor management
  "instructors:manage": ["ADMIN", "SUPER_ADMIN"],
  "mentorship:manage": ["ADMIN", "SUPER_ADMIN"],
  "compensation:manage": ["ADMIN", "SUPER_ADMIN"],
  // Phase 14 — platform operations (adapted to the existing colon convention)
  "users:suspend": ["ADMIN", "SUPER_ADMIN"],
  "content:review": ["ADMIN", "SUPER_ADMIN"],
  "payments:operations": ["ADMIN", "SUPER_ADMIN"],
  "refunds:manage": ["ADMIN", "SUPER_ADMIN"],
  "security:view": ["ADMIN", "SUPER_ADMIN"],
  "audit:export": ["SUPER_ADMIN"],
  "settings:manage": ["SUPER_ADMIN"],
  "flags:manage": ["SUPER_ADMIN"],
  "reports:export": ["ADMIN", "SUPER_ADMIN"],
  "notifications:admin": ["ADMIN", "SUPER_ADMIN"],
  "health:view": ["ADMIN", "SUPER_ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export interface RoleSubject {
  role: Role;
}

/** Exact role match. */
export function hasRole(subject: RoleSubject | null | undefined, role: Role): boolean {
  return subject?.role === role;
}

/** Hierarchy check: subject's rank is at least `minimumRole`'s rank. */
export function hasMinimumRole(
  subject: RoleSubject | null | undefined,
  minimumRole: Role,
): boolean {
  if (!subject) return false;
  return ROLE_RANK[subject.role] >= ROLE_RANK[minimumRole];
}

/** Permission check against the explicit allow-list; SUPER_ADMIN passes all. */
export function hasPermission(
  subject: RoleSubject | null | undefined,
  permission: Permission,
): boolean {
  if (!subject) return false;
  if (subject.role === "SUPER_ADMIN") return true;
  return (PERMISSIONS[permission] as readonly Role[]).includes(subject.role);
}

/** ADMIN or above (ADMIN, SUPER_ADMIN). */
export function isAdmin(subject: RoleSubject | null | undefined): boolean {
  return hasMinimumRole(subject, "ADMIN");
}

export interface ManageableSubject {
  id: string;
  role: Role;
}

/**
 * Whether `actor` may perform a management action (status change, role
 * change, suspend/reactivate) on `target`:
 * - the actor's rank must be STRICTLY higher than the target's rank, so a
 *   moderator cannot touch another moderator and admins cannot manage admins;
 * - nobody manages their own account through this path (self role/status
 *   changes are never allowed);
 * - role ASSIGNMENT additionally requires the `users:promote` permission
 *   (SUPER_ADMIN only) — callers enforce that separately.
 */
export function canManageTarget(
  actor: ManageableSubject | null | undefined,
  target: ManageableSubject | null | undefined,
): boolean {
  if (!actor || !target) return false;
  if (actor.id === target.id) return false;
  return ROLE_RANK[actor.role] > ROLE_RANK[target.role];
}

/**
 * Whether the platform still has a usable SUPER_ADMIN after removing
 * `activeSuperAdminCount - 1` of them — i.e. the last active SUPER_ADMIN is
 * protected from demotion, suspension and banning.
 */
export function isLastActiveSuperAdmin(activeSuperAdminCount: number): boolean {
  return activeSuperAdminCount <= 1;
}
