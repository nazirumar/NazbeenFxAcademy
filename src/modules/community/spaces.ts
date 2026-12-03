import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { CommunityPosting, CommunitySpaceKind, CommunitySpaceStatus } from "@prisma/client";

/**
 * Community space administration (Phase 10) — create/update/reorder/archive
 * and global settings. Admin-only at the service layer (the /admin layout
 * already requires ADMIN; instructors/mentors read, admins manage).
 */

export type SpaceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION" | "CONFLICT"; message: string };

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;

function isAdmin(user: SessionUser): boolean {
  return hasMinimumRole(user as never, "ADMIN");
}

export async function listSpacesForAdmin(user: SessionUser) {
  if (!isAdmin(user)) return [];
  return db.communitySpace.findMany({
    orderBy: [{ status: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      course: { select: { title: true, slug: true } },
      _count: { select: { threads: true, follows: true } },
    },
  });
}

export async function listActiveSpaces() {
  return db.communitySpace.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { course: { select: { title: true, slug: true } } },
  });
}

export interface UpsertSpaceInput {
  id?: string;
  slug: string;
  name: string;
  description: string;
  kind: CommunitySpaceKind;
  courseId?: string | null;
  posting: CommunityPosting;
  sortOrder?: number;
}

export async function upsertSpace(
  admin: SessionUser,
  input: UpsertSpaceInput,
): Promise<SpaceResult<{ id: string; slug: string }>> {
  if (!isAdmin(admin)) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const slug = input.slug.trim().toLowerCase();
  if (!SLUG_PATTERN.test(slug)) {
    return { ok: false, code: "VALIDATION", message: "Slug: 2-41 lowercase letters, numbers or dashes." };
  }
  if (input.name.trim().length < 3 || input.name.trim().length > 60) {
    return { ok: false, code: "VALIDATION", message: "Name: 3-60 characters." };
  }
  if (input.kind === "COURSE") {
    if (!input.courseId) return { ok: false, code: "VALIDATION", message: "Course spaces need a course." };
    const course = await db.course.findUnique({ where: { id: input.courseId }, select: { id: true } });
    if (!course) return { ok: false, code: "VALIDATION", message: "Course not found." };
  }

  if (input.id) {
    const existing = await db.communitySpace.findUnique({ where: { id: input.id } });
    if (!existing) return { ok: false, code: "NOT_FOUND", message: "Space not found." };
    const slugConflict = await db.communitySpace.findUnique({ where: { slug } });
    if (slugConflict && slugConflict.id !== input.id) {
      return { ok: false, code: "CONFLICT", message: "That slug is already in use." };
    }
    const updated = await db.communitySpace.update({
      where: { id: input.id },
      data: {
        slug,
        name: input.name.trim(),
        description: input.description.trim().slice(0, 500),
        kind: input.kind,
        courseId: input.kind === "COURSE" ? input.courseId : null,
        posting: input.posting,
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
      select: { id: true, slug: true },
    });
    await writeAudit({ actorId: admin.id, actorEmail: admin.email, action: "community.space.update", targetType: "communitySpace", targetId: updated.id, metadata: { slug } });
    return { ok: true, data: updated };
  }

  const slugConflict = await db.communitySpace.findUnique({ where: { slug } });
  if (slugConflict) return { ok: false, code: "CONFLICT", message: "That slug is already in use." };
  const created = await db.communitySpace.create({
    data: {
      slug,
      name: input.name.trim(),
      description: input.description.trim().slice(0, 500),
      kind: input.kind,
      courseId: input.kind === "COURSE" ? input.courseId : null,
      posting: input.posting,
      sortOrder: input.sortOrder ?? 100,
      createdById: admin.id,
    },
    select: { id: true, slug: true },
  });
  await writeAudit({ actorId: admin.id, actorEmail: admin.email, action: "community.space.create", targetType: "communitySpace", targetId: created.id, metadata: { slug } });
  return { ok: true, data: created };
}

export async function setSpaceStatus(
  admin: SessionUser,
  spaceId: string,
  status: CommunitySpaceStatus,
): Promise<SpaceResult<{ id: string }>> {
  if (!isAdmin(admin)) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const space = await db.communitySpace.findUnique({ where: { id: spaceId }, select: { id: true } });
  if (!space) return { ok: false, code: "NOT_FOUND", message: "Space not found." };
  await db.communitySpace.update({ where: { id: spaceId }, data: { status } });
  await writeAudit({ actorId: admin.id, actorEmail: admin.email, action: status === "ACTIVE" ? "community.space.activate" : "community.space.archive", targetType: "communitySpace", targetId: spaceId });
  return { ok: true, data: { id: spaceId } };
}

export async function reorderSpaces(
  admin: SessionUser,
  orderedIds: string[],
): Promise<SpaceResult<{ count: number }>> {
  if (!isAdmin(admin)) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  await db.$transaction(
    orderedIds.map((id, index) =>
      db.communitySpace.update({ where: { id }, data: { sortOrder: index }, select: { id: true } }),
    ),
  );
  await writeAudit({ actorId: admin.id, actorEmail: admin.email, action: "community.space.reorder", targetType: "communitySpace", metadata: { count: orderedIds.length } });
  return { ok: true, data: { count: orderedIds.length } };
}

export async function getCommunitySettings() {
  return db.communitySettings.findUnique({ where: { id: "default" } });
}

export async function ensureCommunitySettings() {
  return db.communitySettings.upsert({
    where: { id: "default" },
    create: { id: "default" },
    update: {},
    select: { id: true, postingEnabled: true, guidelinesMd: true },
  });
}

export async function updateCommunitySettings(
  admin: SessionUser,
  input: { postingEnabled?: boolean; guidelinesMd?: string | null },
): Promise<SpaceResult<{ postingEnabled: boolean }>> {
  if (!isAdmin(admin)) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const settings = await ensureCommunitySettings();
  const updated = await db.communitySettings.update({
    where: { id: settings.id },
    data: {
      ...(input.postingEnabled !== undefined ? { postingEnabled: input.postingEnabled } : {}),
      ...(input.guidelinesMd !== undefined
        ? { guidelinesMd: input.guidelinesMd === null ? null : input.guidelinesMd.slice(0, 10000) }
        : {}),
      updatedById: admin.id,
    },
    select: { postingEnabled: true },
  });
  await writeAudit({
    actorId: admin.id,
    actorEmail: admin.email,
    action: "community.settings.update",
    targetType: "communitySettings",
    targetId: settings.id,
    metadata: { postingEnabled: updated.postingEnabled },
  });
  return { ok: true, data: { postingEnabled: updated.postingEnabled } };
}
