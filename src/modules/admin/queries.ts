import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";

/**
 * Admin data access (modules/admin). Read-only statistics for Phase 01A —
 * every value is computed from the database, never invented.
 */

export interface PlatformStats {
  totalUsers: number;
  activeUsers: number;
  students: number;
  admins: number;
  verifiedEmails: number;
  profiles: number;
}

export const getPlatformStats = cache(async (): Promise<PlatformStats> => {
  const [totalUsers, activeUsers, students, admins, verifiedEmails, profiles] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { status: "ACTIVE" } }),
    db.user.count({ where: { role: "STUDENT" } }),
    db.user.count({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }),
    db.user.count({ where: { emailVerified: { not: null } } }),
    db.profile.count(),
  ]);

  return { totalUsers, activeUsers, students, admins, verifiedEmails, profiles };
});

export const getRecentUsers = cache(async (limit = 50) => {
  return db.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
});

export const AUDIT_LOGS_PER_PAGE = 25;

/** Paginated audit trail (newest first) for the admin Audit Logs page. */
export interface AuditLogFilters {
  action?: string;
  actorEmail?: string;
  targetType?: string;
  outcome?: string;
  from?: string;
  to?: string;
}

export const getAuditLogs = cache(async (page = 1, filters: AuditLogFilters = {}) => {
  const safePage = Math.max(1, page);
  const where = {
    ...(filters.action ? { action: { contains: filters.action, mode: "insensitive" as const } } : {}),
    ...(filters.actorEmail ? { actorEmail: { contains: filters.actorEmail, mode: "insensitive" as const } } : {}),
    ...(filters.targetType ? { targetType: filters.targetType } : {}),
    ...(filters.outcome ? { outcome: filters.outcome } : {}),
    ...(filters.from || filters.to
      ? { createdAt: { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) } }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * AUDIT_LOGS_PER_PAGE,
      take: AUDIT_LOGS_PER_PAGE,
    }),
    db.auditLog.count({ where }),
  ]);
  return {
    items,
    total,
    page: safePage,
    perPage: AUDIT_LOGS_PER_PAGE,
    totalPages: Math.max(1, Math.ceil(total / AUDIT_LOGS_PER_PAGE)),
  };
});
