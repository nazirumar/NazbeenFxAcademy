import "server-only";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { writeAudit } from "@/lib/audit";
import { getRequestCorrelationId } from "@/lib/request-context";
import { createNotification } from "@/lib/notifications";
import { canManageTarget, isLastActiveSuperAdmin, ROLES, type Role } from "@/modules/auth/roles";
import { fail, ok, type ApiResult } from "@/types/api";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

const log = logger.child("admin");

/**
 * Admin student-management services. Every function takes the ACTOR resolved
 * from the session and re-verifies permissions here — the caller (page or
 * server action) is never trusted to have checked anything.
 */

export const STUDENTS_PER_PAGE = 20;

const statusChangeSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "BANNED"]),
  reason: z.string().trim().max(300).optional(),
});

const roleChangeSchema = z.object({
  role: z.enum(ROLES),
  reason: z.string().trim().max(300).optional(),
});

export interface StudentListQuery {
  q?: string;
  role?: Role;
  status?: string;
  page?: number;
}

const VALID_STATUSES = ["ACTIVE", "PENDING", "SUSPENDED", "BANNED"] as const;
type ValidStatus = (typeof VALID_STATUSES)[number];

export async function listStudents(query: StudentListQuery) {
  const page = Math.max(1, query.page ?? 1);
  const where: Prisma.UserWhereInput = {};

  if (query.q) {
    where.OR = [
      { email: { contains: query.q, mode: "insensitive" } },
      { name: { contains: query.q, mode: "insensitive" } },
    ];
  }
  if (query.role) {
    where.role = query.role;
  }
  const status = VALID_STATUSES.includes(query.status as ValidStatus)
    ? (query.status as ValidStatus)
    : undefined;
  if (status) {
    where.status = status;
  }

  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * STUDENTS_PER_PAGE,
      take: STUDENTS_PER_PAGE,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        emailVerified: true,
        createdAt: true,
      },
    }),
    db.user.count({ where }),
  ]);

  return { items, total, page, perPage: STUDENTS_PER_PAGE, totalPages: Math.max(1, Math.ceil(total / STUDENTS_PER_PAGE)) };
}

export interface AdminActor {
  id: string;
  email: string | null;
  role: Role;
  /** True when the actor holds `students:manage` (MODERATOR+). */
  canManageStudents: boolean;
  /** True when the actor holds `users:promote` (SUPER_ADMIN). */
  canPromote: boolean;
}

export async function getStudentDetail(targetId: string) {
  const user = await db.user.findUnique({
    where: { id: targetId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      emailVerified: true,
      createdAt: true,
      updatedAt: true,
      profile: { select: { displayName: true, bio: true, timezone: true, country: true, preferredLanguage: true } },
      enrollments: {
        orderBy: { enrolledAt: "desc" },
        select: { id: true, courseId: true, status: true, progress: true, enrolledAt: true },
      },
      goals: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, title: true, status: true, createdAt: true } },
      preferences: { select: { theme: true, timezone: true, dailyStudyGoalMinutes: true } },
    },
  });
  if (!user) return null;

  const [activities, studyAggregate, notificationsCount] = await Promise.all([
    db.studentActivity.findMany({
      where: { userId: targetId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, activityType: true, description: true, createdAt: true },
    }),
    db.studySession.aggregate({ where: { userId: targetId }, _sum: { durationSeconds: true } }),
    db.notification.count({ where: { userId: targetId } }),
  ]);

  return {
    ...user,
    recentActivity: activities,
    studySecondsTotal: studyAggregate._sum.durationSeconds ?? 0,
    notificationsCount,
  };
}

/** Active SUPER_ADMIN count — protects the last one from lockout. */
async function activeSuperAdminCount(): Promise<number> {
  return db.user.count({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
}

export async function changeUserStatus(
  actor: AdminActor,
  targetId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string; status: string }>> {
  // Defense-in-depth: re-verify permission server-side even though the
  // calling page/action also guards.
  if (!actor.canManageStudents) {
    return fail("FORBIDDEN", "You do not have permission to manage accounts.");
  }

  const parsed = statusChangeSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid status change.", zodFields(parsed.error));
  }

  const target = await db.user.findUnique({
    where: { id: targetId },
    select: { id: true, email: true, role: true, status: true, name: true },
  });
  if (!target) return fail("NOT_FOUND", "Account not found.");

  if (!canManageTarget({ id: actor.id, role: actor.role }, { id: target.id, role: target.role })) {
    return fail(
      "FORBIDDEN",
      actor.id === target.id
        ? "You cannot change the status of your own account."
        : "Your role does not allow managing this account.",
    );
  }

  // Protect the last active SUPER_ADMIN from suspension/ban.
  if (target.role === "SUPER_ADMIN" && parsed.data.status !== "ACTIVE") {
    const count = await activeSuperAdminCount();
    if (isLastActiveSuperAdmin(count)) {
      return fail("CONFLICT", "The last active Super Admin account cannot be suspended or banned.");
    }
  }

  if (target.status === parsed.data.status) {
    return ok({ id: target.id, status: target.status });
  }

  await db.user.update({ where: { id: target.id }, data: { status: parsed.data.status } });

  const reasonSuffix = parsed.data.reason ? ` Reason: ${parsed.data.reason}` : "";
  await createNotification({
    userId: target.id,
    type: "SECURITY_ALERT",
    title: `Account status changed to ${parsed.data.status}`,
    message:
      parsed.data.status === "ACTIVE"
        ? `Your account access was restored.${reasonSuffix}`
        : `Your account is now ${parsed.data.status}. You cannot sign in while access is restricted.${reasonSuffix}`,
    actionUrl: "/dashboard",
  });
  await writeAudit({
    correlationId: await getRequestCorrelationId(),
    actorId: actor.id,
    actorEmail: actor.email,
    action: "user.status_changed",
    targetType: "user",
    targetId: target.id,
    targetEmail: target.email,
    metadata: { from: target.status, to: parsed.data.status, reason: parsed.data.reason ?? null },
  });
  log.info("user status changed", { targetId: target.id, to: parsed.data.status });

  return ok({ id: target.id, status: parsed.data.status });
}

export async function changeUserRole(
  actor: AdminActor,
  targetId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string; role: Role }>> {
  // Role assignment requires `users:promote` — SUPER_ADMIN only.
  if (!actor.canPromote) {
    return fail("FORBIDDEN", "Only a Super Admin can change account roles.");
  }

  const parsed = roleChangeSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid role change.", zodFields(parsed.error));
  }

  const target = await db.user.findUnique({
    where: { id: targetId },
    select: { id: true, email: true, role: true, status: true },
  });
  if (!target) return fail("NOT_FOUND", "Account not found.");

  if (!canManageTarget({ id: actor.id, role: actor.role }, { id: target.id, role: target.role })) {
    return fail(
      "FORBIDDEN",
      actor.id === target.id
        ? "You cannot change the role of your own account."
        : "Your role does not allow managing this account.",
    );
  }

  // Protect the last active SUPER_ADMIN from demotion.
  if (target.role === "SUPER_ADMIN" && parsed.data.role !== "SUPER_ADMIN") {
    const count = await activeSuperAdminCount();
    if (isLastActiveSuperAdmin(count)) {
      return fail("CONFLICT", "The last active Super Admin account cannot be demoted.");
    }
  }

  if (target.role === parsed.data.role) {
    return ok({ id: target.id, role: target.role });
  }

  await db.user.update({ where: { id: target.id }, data: { role: parsed.data.role } });

  await createNotification({
    userId: target.id,
    type: "SECURITY_ALERT",
    title: "Your account role was changed",
    message: `Your role is now ${parsed.data.role}.${parsed.data.reason ? ` Reason: ${parsed.data.reason}` : ""}`,
    actionUrl: "/dashboard",
  });
  await writeAudit({
    correlationId: await getRequestCorrelationId(),
    actorId: actor.id,
    actorEmail: actor.email,
    action: "user.role_changed",
    targetType: "user",
    targetId: target.id,
    targetEmail: target.email,
    metadata: { from: target.role, to: parsed.data.role, reason: parsed.data.reason ?? null },
  });
  log.info("user role changed", { targetId: target.id, to: parsed.data.role });

  return ok({ id: target.id, role: parsed.data.role });
}

function zodFields(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
