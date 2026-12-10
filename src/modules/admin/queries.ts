import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getProviderStatus } from "@/lib/ai/provider";
import { getPushConfiguration } from "@/lib/push";
import { getProvider } from "@/modules/billing/service";
import type { FeatureStatus } from "@/config/feature-status";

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

export interface FeatureStatusRow {
  name: string;
  status: FeatureStatus;
  detail: string;
}

/**
 * Readiness of the platform's major capabilities, computed from the live
 * configuration instead of hard-coded prose. A capability that ships but whose
 * credentials are missing reports "needs configuration" — it is never labelled
 * as unbuilt, and never labelled live when it cannot run.
 */
export function getFeatureStatuses(): FeatureStatusRow[] {
  const paymentsConfigured = getProvider().isConfigured();
  const ai = getProviderStatus();
  const emailConfigured = Boolean(env.RESEND_API_KEY);
  const push = getPushConfiguration();

  return [
    {
      name: "Accounts, auth & sessions",
      status: "live",
      detail: emailConfigured
        ? "Credentials sign-in, email verification, password reset and session revocation are wired, and transactional email is delivered."
        : "Credentials sign-in, verification, reset and session revocation are wired; verification and reset emails need RESEND_API_KEY before they are actually delivered.",
    },
    {
      name: "Roles & server-side authorization",
      status: "live",
      detail: "Seven-rank hierarchy with explicit permission allow-lists; every page and API re-checks the database.",
    },
    {
      name: "Course & lesson management",
      status: "live",
      detail: "Courses, modules, lessons, quizzes, attachments and publishing are database-backed.",
    },
    {
      name: "Memberships & payments (Paystack)",
      status: paymentsConfigured ? "live" : "needs-configuration",
      detail: paymentsConfigured
        ? "Paystack keys are present; checkout, webhook signature verification and refunds call the live API."
        : "PAYSTACK_SECRET_KEY is not set — checkout is closed and no payment flow is simulated.",
    },
    {
      name: "Community & moderation tools",
      status: "live",
      detail: "Spaces, threads, reports and the moderation queue are database-backed.",
    },
    {
      name: "Installable app & offline shell",
      status: "live",
      detail:
        "Web app manifest, icons and a service worker with an offline notice page. Authenticated pages are never cached, so a shared device cannot leak a session offline.",
    },
    {
      name: "Browser web push (VAPID)",
      status: push.configured ? "live" : "needs-configuration",
      detail: push.configured
        ? "VAPID keys are present; subscribed devices receive a push mirror of in-app notifications and delivery failures are pruned."
        : "VAPID keys are not set - Settings reports push as not configured and in-app notifications keep working. Generate keys with `npx web-push generate-vapid-keys`.",
    },
    {
      name: "AI tutor configuration",
      status: ai.configured ? "live" : "needs-configuration",
      detail: ai.configured
        ? `Provider ${ai.provider ?? "unknown"} · model ${ai.model ?? "unknown"} · API key ${ai.apiKey ?? "unknown"}.`
        : "No AI provider is configured — AI answers stay disabled and are never simulated.",
    },
  ];
}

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
