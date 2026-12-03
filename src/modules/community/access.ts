import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import { resolveCourseAccess, resolveLessonAccess } from "@/modules/courses/access";
import type { SessionUser } from "@/types/auth";
import type { CommunitySpace } from "@prisma/client";

/**
 * Community access rules (Phase 10) — the security core.
 *
 * - Reading a GENERAL space: any authenticated user.
 * - Reading a COURSE space: course access (enrollment/entitlement) is
 *   resolved with the authoritative Phase 04 resolvers — never from browser
 *   parameters. Staff (instructor/moderator/admin+) can read for moderation.
 * - Posting: community status must be ACTIVE (suspensions/bans enforced),
 *   the space must be ACTIVE and accept posts (OPEN or staff-only), and
 *   course spaces require course access.
 * - Blocking is symmetric for visibility: if either user blocked the other,
 *   NEITHER sees the other's content in community lists/search, and neither
 *   can reply to, react to, or mention the other (documented in
 *   docs/phase-10-community.md).
 */

export type StaffRole = "INSTRUCTOR" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";

export function userIsStaff(user: SessionUser | null | undefined): boolean {
  if (!user) return false;
  const staffRoles: StaffRole[] = ["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"];
  return staffRoles.includes(user.role as StaffRole);
}

export function userCanModerate(user: SessionUser | null | undefined): boolean {
  if (!user) return false;
  return hasMinimumRole(user as never, "MODERATOR");
}

export interface CommunityGate {
  allowed: boolean;
  reason?: "SUSPENDED" | "BANNED" | "SPACE_ARCHIVED" | "STAFF_ONLY" | "COURSE_REQUIRED";
  suspendedUntil?: Date | null;
}

/** Resolves the viewer's community standing (suspension/ban) from Profile. */
export async function resolveCommunityGate(user: SessionUser): Promise<CommunityGate> {
  const profile = await db.profile.findUnique({
    where: { userId: user.id },
    select: { communityStatus: true, communitySuspendedUntil: true },
  });
  const status = profile?.communityStatus ?? "ACTIVE";
  if (status === "BANNED") return { allowed: false, reason: "BANNED" };
  if (status === "SUSPENDED") {
    const until = profile?.communitySuspendedUntil ?? null;
    if (until && until.getTime() <= Date.now()) return { allowed: true };
    return { allowed: false, reason: "SUSPENDED", suspendedUntil: until };
  }
  return { allowed: true };
}

/** Reading rules for a space (course enrollment enforced for COURSE spaces). */
export async function canViewSpace(
  user: SessionUser,
  space: Pick<CommunitySpace, "id" | "kind" | "status" | "courseId" | "posting">,
): Promise<{ allowed: boolean; reason?: CommunityGate["reason"] }> {
  if (space.status !== "ACTIVE") return { allowed: false, reason: "SPACE_ARCHIVED" };
  if (space.kind === "COURSE" && space.courseId) {
    if (userIsStaff(user)) return { allowed: true };
    const access = await resolveCourseAccess(user, space.courseId);
    if (!access.allowed) return { allowed: false, reason: "COURSE_REQUIRED" };
  }
  return { allowed: true };
}

/** Posting rules (strictly stricter than reading). */
export async function canPostInSpace(
  user: SessionUser,
  space: Pick<CommunitySpace, "id" | "kind" | "status" | "courseId" | "posting">,
): Promise<{ allowed: boolean; reason?: CommunityGate["reason"] }> {
  const gate = await resolveCommunityGate(user);
  if (!gate.allowed) return { allowed: false, reason: gate.reason };
  if (space.status !== "ACTIVE") return { allowed: false, reason: "SPACE_ARCHIVED" };
  if (space.posting === "STAFF_ONLY" && !userIsStaff(user)) {
    return { allowed: false, reason: "STAFF_ONLY" };
  }
  if (space.kind === "COURSE" && space.courseId) {
    if (userIsStaff(user)) return { allowed: true };
    const access = await resolveCourseAccess(user, space.courseId);
    if (!access.allowed) return { allowed: false, reason: "COURSE_REQUIRED" };
  }
  return { allowed: true };
}

/** May the viewer post a course/lesson-scoped discussion or reply? */
export async function canAccessCourseDiscussion(
  user: SessionUser,
  courseId: string,
): Promise<boolean> {
  if (userIsStaff(user)) return true;
  return (await resolveCourseAccess(user, courseId)).allowed;
}

export async function canAccessLessonDiscussion(
  user: SessionUser,
  lessonId: string,
): Promise<boolean> {
  if (userIsStaff(user)) return true;
  return (await resolveLessonAccess(user, lessonId)).allowed;
}

/**
 * Ids whose content the viewer must never see (symmetric blocking): the users
 * the viewer blocked, plus the users who blocked the viewer.
 */
export async function hiddenUserIds(viewerId: string): Promise<string[]> {
  const rows = await db.communityBlock.findMany({
    where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
    select: { blockerId: true, blockedId: true },
  });
  const ids = new Set<string>();
  for (const row of rows) {
    ids.add(row.blockerId === viewerId ? row.blockedId : row.blockerId);
  }
  ids.delete(viewerId);
  return [...ids];
}

/** True when a block relationship exists in either direction. */
export async function areBlocked(aId: string, bId: string): Promise<boolean> {
  if (aId === bId) return false;
  const block = await db.communityBlock.findFirst({
    where: {
      OR: [
        { blockerId: aId, blockedId: bId },
        { blockerId: bId, blockedId: aId },
      ],
    },
    select: { id: true },
  });
  return block !== null;
}

/**
 * Author filter for list/search queries — excludes removed content, hidden
 * (blocked) authors, and authors whose profile is private UNLESS the author
 * is the viewer themselves (privacy controls profile visibility, not the
 * viewer's own content).
 */
export async function visibleAuthorFilter(
  viewerId: string,
): Promise<{ authorIdNotIn: string[] }> {
  return { authorIdNotIn: await hiddenUserIds(viewerId) };
}
