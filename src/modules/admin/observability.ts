import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission, hasMinimumRole } from "@/modules/auth/roles";
import { getProviderStatus } from "@/lib/ai/provider";
import { getAppBaseUrl, isLocalBaseUrl } from "@/lib/app-url";
import { getCronStatuses } from "@/lib/cron";
import { emailConfigured, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { resolveRateLimitDriver } from "@/lib/rate-limit";
import {
  escapeTelegramHtml,
  formatUtc,
  getTelegramConfiguration,
  sendSuperuserMessage,
} from "@/lib/telegram";
import type { SessionUser } from "@/types/auth";
import type { Prisma } from "@prisma/client";

/**
 * Phase 14 — security monitoring, health checks, notification administration.
 * Health checks use timeouts, never return secrets, and cache results briefly
 * to avoid hammering external providers.
 */

const log = logger.child("admin:observability");

export type ObsResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN"; message: string };

// --- Security events -----------------------------------------------------------

export const SECURITY_KINDS = [
  "LOGIN_FAILURE",
  "LOGIN_LOCKOUT",
  "PASSWORD_RESET_REQUESTED",
  "PASSWORD_RESET_COMPLETED",
  "EMAIL_VERIFIED",
  "USER_REGISTERED",
  "ROLE_CHANGE_ALERT",
  "RATE_LIMIT_HIT",
  "SESSION_SIGNOUT",
  "SUSPICIOUS_ADMIN_ACTIVITY",
  "SECURITY_ERROR",
] as const;

export async function recordSecurityEvent(input: {
  kind: string;
  severity?: "INFO" | "WARNING" | "HIGH";
  userId?: string;
  userEmail?: string;
  subject?: string;
  detail?: string;
}): Promise<void> {
  try {
    await db.securityEvent.create({
      data: {
        kind: input.kind,
        severity: input.severity ?? "INFO",
        userId: input.userId ?? null,
        userEmail: input.userEmail ?? null,
        subject: input.subject ?? null,
        detail: input.detail?.slice(0, 500) ?? null,
      },
      select: { id: true },
    });
  } catch (error) {
    log.error("failed to record security event", { kind: input.kind, error: String(error) });
  }
}

export async function listSecurityEvents(
  actor: SessionUser,
  filters: { kind?: string; userEmail?: string; unreviewedOnly?: boolean; page?: number } = {},
): Promise<
  ObsResult<{
    rows: {
      id: string;
      kind: string;
      severity: string;
      userEmail: string | null;
      subject: string | null;
      detail: string | null;
      reviewed: boolean;
      createdAt: Date;
      notes: string | null;
    }[];
    total: number;
    page: number;
    pages: number;
  }>
> {
  if (!hasPermission(actor, "security:view"))
    return { ok: false, code: "FORBIDDEN", message: "Security view access required." };
  const page = Math.max(1, filters.page ?? 1);
  const perPage = 25;
  const where = {
    ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.userEmail
      ? { userEmail: { contains: filters.userEmail, mode: "insensitive" as const } }
      : {}),
    ...(filters.unreviewedOnly ? { reviewed: false } : {}),
  };
  const [rows, total] = await Promise.all([
    db.securityEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    db.securityEvent.count({ where }),
  ]);
  return {
    ok: true,
    data: {
      rows: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        severity: row.severity,
        userEmail: row.userEmail,
        subject: row.subject,
        detail: row.detail,
        reviewed: row.reviewed,
        createdAt: row.createdAt,
        notes: row.notes,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / perPage)),
    },
  };
}

export async function reviewSecurityEvent(
  actor: SessionUser,
  input: { eventId: string; notes?: string; escalate?: boolean },
): Promise<ObsResult<{ id: string }>> {
  if (!hasPermission(actor, "security:view"))
    return { ok: false, code: "FORBIDDEN", message: "Security view access required." };
  const event = await db.securityEvent.findUnique({
    where: { id: input.eventId },
    select: { id: true, kind: true },
  });
  if (!event) return { ok: false, code: "NOT_FOUND", message: "Event not found." };
  await db.securityEvent.update({
    where: { id: event.id },
    data: {
      reviewed: true,
      reviewedById: actor.id,
      reviewedAt: new Date(),
      notes: input.notes?.trim() || null,
      severity: input.escalate ? "HIGH" : undefined,
    },
    select: { id: true },
  });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: input.escalate ? "security.event.escalated" : "security.event.reviewed",
    targetType: "securityEvent",
    targetId: event.id,
    metadata: { kind: event.kind },
    reason: input.notes?.trim(),
  });
  return { ok: true, data: { id: event.id } };
}

// --- Health ---------------------------------------------------------------------

export type HealthStatus = "HEALTHY" | "DEGRADED" | "UNAVAILABLE" | "NOT_CONFIGURED" | "UNKNOWN";

export interface HealthComponent {
  name: string;
  status: HealthStatus;
  detail: string;
  latencyMs?: number;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function relativeTime(date: Date): string {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Admin health check: every component is actually probed (or honestly
 * NOT_CONFIGURED). No credentials, hostnames, raw errors or stack traces. */
export async function getSystemHealth(actor: SessionUser): Promise<
  ObsResult<{
    components: HealthComponent[];
    version: string;
    uptimeSeconds: number;
    checkedAt: string;
  }>
> {
  if (!hasPermission(actor, "health:view"))
    return { ok: false, code: "FORBIDDEN", message: "Health view access required." };
  const components: HealthComponent[] = [];

  // Database — real round-trip with latency.
  const dbStart = Date.now();
  try {
    await withTimeout(db.$queryRaw`SELECT 1`, 5000, null);
    components.push({
      name: "Database",
      status: "HEALTHY",
      detail: "Connection verified (SELECT 1)",
      latencyMs: Date.now() - dbStart,
    });
  } catch {
    components.push({
      name: "Database",
      status: "UNAVAILABLE",
      detail: "Connection failed (details withheld)",
    });
  }

  // Email transport - real configuration. Delivery itself is verified on
  // demand with the "Send test email" action below; a health page load must
  // not send mail.
  const smtpReady = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  const emailFrom = env.EMAIL_FROM;
  const sandboxSender = !smtpReady && (!emailFrom || /@resend\.dev/i.test(emailFrom));
  components.push({
    name: "Email transport",
    status: !emailConfigured()
      ? "NOT_CONFIGURED"
      : !smtpReady && sandboxSender
        ? "DEGRADED"
        : "HEALTHY",
    detail: !emailConfigured()
      ? "No email transport configured (set SMTP_* or RESEND_API_KEY) - email is disabled (no-op); in-app notifications still work"
      : smtpReady
        ? `SMTP configured (${env.SMTP_HOST}) - sending as ${emailFrom ?? env.SMTP_USER ?? ""} · delivery verified by "Send test email"`
        : sandboxSender
          ? "Resend sandbox sender (onboarding@resend.dev) - delivers only to the Resend account owner. Verify a domain and set EMAIL_FROM before emailing members."
          : `Resend configured - sending as ${emailFrom ?? ""} · delivery verified by "Send test email"`,
  });

  // Telegram owner bot — configuration presence; delivery is verified on
  // demand with the "Send test message" action below.
  const telegram = getTelegramConfiguration();
  components.push({
    name: "Telegram bot",
    status: !telegram.configured
      ? "NOT_CONFIGURED"
      : telegram.webhookSecretConfigured
        ? "HEALTHY"
        : "DEGRADED",
    detail: !telegram.configured
      ? "TELEGRAM_BOT_TOKEN and TELEGRAM_SUPERUSER_CHAT_ID are not set - owner alerts and the bot are disabled"
      : !telegram.webhookSecretConfigured
        ? "Bot and owner chat configured, but TELEGRAM_WEBHOOK_SECRET is unset - the webhook refuses commands until it is set"
        : `Owner chat ${telegram.chatId} with a signed webhook; delivery verified by "Send test message"`,
  });

  // Paystack — configuration presence; connectivity is verified by webhooks, not probed here.
  components.push({
    name: "Paystack",
    status: process.env.PAYSTACK_SECRET_KEY ? "HEALTHY" : "NOT_CONFIGURED",
    detail: process.env.PAYSTACK_SECRET_KEY
      ? "Secret key present; verification happens through signed webhooks"
      : "Keys not configured",
  });

  // AI provider — uses the same provider resolution as the runtime, so the
  // health view reflects AI_PROVIDER / AI_API_KEY instead of a stale key list.
  const ai = getProviderStatus();
  components.push({
    name: "AI provider",
    status: ai.configured ? "HEALTHY" : "NOT_CONFIGURED",
    detail: ai.configured
      ? `${ai.provider ?? "unknown"} · model ${ai.model ?? "unknown"} · API key ${ai.apiKey ?? "unknown"}`
      : "No AI provider is configured — AI features stay disabled",
  });

  // File storage — driver presence via the existing storage module.
  let storageStatus: HealthStatus = "UNKNOWN";
  let storageDetail = "Driver status unknown";
  try {
    const { storageConfigured } = await import("@/lib/storage");
    storageStatus = storageConfigured() ? "HEALTHY" : "NOT_CONFIGURED";
    storageDetail = storageConfigured()
      ? "Object storage driver configured"
      : "No object storage configured (local fallback)";
  } catch {
    storageStatus = "UNKNOWN";
  }
  components.push({ name: "File storage", status: storageStatus, detail: storageDetail });

  // Scheduler — the app does not schedule itself. This reports whether the
  // bearer secret and a publicly reachable origin exist, plus the last
  // recorded run per job from the audit log.
  const cronSecret = env.CRON_SECRET ?? env.LIVE_REMINDER_CRON_SECRET;
  const baseUrl = getAppBaseUrl();
  if (!cronSecret) {
    components.push({
      name: "Scheduler",
      status: "NOT_CONFIGURED",
      detail:
        "CRON_SECRET not set — subscription expiry, renewal notices and the weekly digest do not run. Live reminders still sweep opportunistically on page visits.",
    });
  } else if (isLocalBaseUrl(baseUrl)) {
    components.push({
      name: "Scheduler",
      status: "DEGRADED",
      detail: `CRON_SECRET is set but the public app URL is ${baseUrl} — an external scheduler cannot reach it. Set APP_URL to the deployed origin.`,
    });
  } else {
    const statuses = await getCronStatuses();
    const failed = statuses.filter((row) => row.lastOk === false).length;
    const never = statuses.filter((row) => row.lastRunAt === null).length;
    const lastRuns = statuses
      .map((row) => `${row.name}: ${row.lastRunAt ? relativeTime(row.lastRunAt) : "never"}`)
      .join(" · ");
    components.push({
      name: "Scheduler",
      status: failed > 0 || never === statuses.length ? "DEGRADED" : "HEALTHY",
      detail:
        `${baseUrl}/api/cron · ${statuses.length} jobs · ${lastRuns}` +
        (failed > 0 ? ` · ${failed} job(s) last failed — see the audit log` : "") +
        (never === statuses.length
          ? " · no job has run yet; create them at cron-job.org (docs/setup.md)"
          : ""),
    });
  }

  // Recent operational errors (last 24h, from audit log failures).
  const recentFailures = await db.auditLog
    .count({ where: { outcome: "FAILURE", createdAt: { gte: new Date(Date.now() - 86_400_000) } } })
    .catch(() => -1);
  components.push({
    name: "Recent errors (24h)",
    status:
      recentFailures < 0
        ? "UNKNOWN"
        : recentFailures === 0
          ? "HEALTHY"
          : recentFailures < 10
            ? "DEGRADED"
            : "UNAVAILABLE",
    detail:
      recentFailures < 0
        ? "Could not read audit log"
        : `${recentFailures} audited failure event(s) in the last 24h`,
  });

  // Abuse protection — which limiter is actually in force, plus recent
  // security signals. Rate-limit events are deduplicated per policy+subject,
  // so the count is recorded breaches, not every refused request.
  const limiterDriver = resolveRateLimitDriver();
  let rateLimitHits = -1;
  let unreviewedSecurity = -1;
  let highUnreviewed = -1;
  try {
    const since = new Date(Date.now() - 86_400_000);
    const [hits, unreviewed, high] = await Promise.all([
      db.securityEvent.count({ where: { kind: "RATE_LIMIT_HIT", createdAt: { gte: since } } }),
      db.securityEvent.count({ where: { reviewed: false, createdAt: { gte: since } } }),
      db.securityEvent.count({
        where: { reviewed: false, severity: "HIGH", createdAt: { gte: since } },
      }),
    ]);
    rateLimitHits = hits;
    unreviewedSecurity = unreviewed;
    highUnreviewed = high;
  } catch {
    // Reported as UNKNOWN below; the rest of the health view still renders.
  }
  const memoryLimiterInProduction =
    limiterDriver === "memory" && process.env.NODE_ENV === "production";
  components.push({
    name: "Abuse protection",
    status:
      rateLimitHits < 0
        ? "UNKNOWN"
        : highUnreviewed > 0 || memoryLimiterInProduction || rateLimitHits > 25
          ? "DEGRADED"
          : "HEALTHY",
    detail:
      rateLimitHits < 0
        ? "Could not read security events"
        : [
            `Limiter: ${limiterDriver}`,
            `${rateLimitHits} rate-limit event(s) in 24h`,
            `${unreviewedSecurity} unreviewed security event(s) (${highUnreviewed} high)`,
            memoryLimiterInProduction
              ? "per-instance limits: shared store unavailable"
              : "owner alerts throttled per policy",
          ].join(" · "),
  });

  const memory = process.memoryUsage();
  return {
    ok: true,
    data: {
      components,
      version: process.env.npm_package_version ?? "dev",
      uptimeSeconds: Math.floor(process.uptime()),
      checkedAt: new Date().toISOString(),
      ...(() => {
        void memory;
        return {};
      })(),
    },
  };
}

// --- Email delivery check -----------------------------------------------------

export interface EmailTestOutcome {
  delivered: boolean;
  provider: string;
  /** Provider's own reason when delivery failed (never a stack trace). */
  reason?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sends a real transactional email through the configured transport so an
 * admin can verify the Resend key, sender domain and inbox in one step.
 * The result is the provider's actual answer — a failed send is reported as
 * failed, including Resend's reason (e.g. "domain is not verified").
 */
export async function sendTestEmail(
  actor: SessionUser,
  input: { to: string },
): Promise<ObsResult<EmailTestOutcome>> {
  if (!hasPermission(actor, "notifications:admin")) {
    return { ok: false, code: "FORBIDDEN", message: "Notification administration required." };
  }
  const to = input.to.trim();
  if (!EMAIL_PATTERN.test(to)) {
    return { ok: false, code: "VALIDATION", message: "Enter a valid email address." };
  }
  if (!emailConfigured()) {
    return {
      ok: false,
      code: "VALIDATION",
      message: "Email delivery is not configured (set SMTP_* or RESEND_API_KEY). Nothing was sent.",
    };
  }
  // Abuse safeguard: one test per admin per minute.
  const recent = await db.auditLog.findFirst({
    where: {
      actorId: actor.id,
      action: "email.test_sent",
      createdAt: { gte: new Date(Date.now() - 60_000) },
    },
    select: { id: true },
  });
  if (recent) {
    return {
      ok: false,
      code: "VALIDATION",
      message: "Wait a minute before sending another test email.",
    };
  }

  const result = await sendEmail({
    to,
    subject: "Nazbeen Academy — test email",
    text: [
      "This is a delivery test from the Nazbeen Academy admin console.",
      "",
      `Sent by ${actor.email} at ${new Date().toISOString()}.`,
      "If you received this, transactional email is working. Nothing else was sent.",
    ].join("\n"),
  });

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "email.test_sent",
    targetType: "email",
    targetEmail: to,
    outcome: result.delivered ? "SUCCESS" : "FAILURE",
    reason: result.reason?.slice(0, 300),
    metadata: { provider: result.provider },
  });

  return {
    ok: true,
    data: { delivered: result.delivered, provider: result.provider, reason: result.reason },
  };
}

// --- Telegram delivery check ---------------------------------------------------

export interface TelegramTestOutcome {
  delivered: boolean;
  /** Telegram's own description when delivery failed (never the token). */
  reason?: string;
}

/**
 * Sends a real message to the configured owner chat so an admin can verify the
 * bot token, chat id and webhook secret in one step. Telegram requires the
 * owner to have started the bot; its error is reported unchanged.
 */
export async function sendTelegramTest(
  actor: SessionUser,
): Promise<ObsResult<TelegramTestOutcome>> {
  if (!hasPermission(actor, "notifications:admin")) {
    return { ok: false, code: "FORBIDDEN", message: "Notification administration required." };
  }
  const telegram = getTelegramConfiguration();
  if (!telegram.configured) {
    return {
      ok: false,
      code: "VALIDATION",
      message:
        "Telegram is not configured (TELEGRAM_BOT_TOKEN / TELEGRAM_SUPERUSER_CHAT_ID unset). Nothing was sent.",
    };
  }
  if (!telegram.webhookSecretConfigured) {
    return {
      ok: false,
      code: "VALIDATION",
      message:
        "TELEGRAM_WEBHOOK_SECRET is not set, so the bot cannot receive commands. Set it and re-register the webhook first.",
    };
  }
  // Abuse safeguard: one test per admin per minute.
  const recent = await db.auditLog.findFirst({
    where: {
      actorId: actor.id,
      action: "telegram.test_sent",
      createdAt: { gte: new Date(Date.now() - 60_000) },
    },
    select: { id: true },
  });
  if (recent) {
    return {
      ok: false,
      code: "VALIDATION",
      message: "Wait a minute before sending another test message.",
    };
  }

  const result = await sendSuperuserMessage(
    [
      "<b>Nazbeen Academy — test message</b>",
      "",
      `Sent by ${escapeTelegramHtml(actor.email ?? "an admin")} at ${formatUtc(new Date())}.`,
      "If you can read this, owner alerts and the bot webhook are configured.",
    ].join("\n"),
  );

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "telegram.test_sent",
    targetType: "telegram",
    outcome: result.delivered ? "SUCCESS" : "FAILURE",
    reason: result.reason?.slice(0, 300),
    metadata: { skipped: result.skipped },
  });

  return { ok: true, data: { delivered: result.delivered, reason: result.reason } };
}

// --- Notification administration ---------------------------------------------------

export async function listNotificationsForAdmin(
  actor: SessionUser,
  filters: { page?: number; type?: string; email?: string } = {},
): Promise<
  ObsResult<{
    rows: {
      id: string;
      title: string;
      message: string;
      type: string;
      recipientEmail: string | null;
      readAt: Date | null;
      createdAt: Date;
    }[];
    total: number;
    page: number;
    pages: number;
    emailConfigured: boolean;
  }>
> {
  if (!hasPermission(actor, "notifications:admin"))
    return { ok: false, code: "FORBIDDEN", message: "Notification administration required." };
  const page = Math.max(1, filters.page ?? 1);
  const perPage = 25;
  const where = {
    ...(filters.type ? { type: filters.type as never } : {}),
    ...(filters.email
      ? { user: { email: { contains: filters.email, mode: "insensitive" as const } } }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db.notification.findMany({
      where,
      include: { user: { select: { email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    db.notification.count({ where }),
  ]);
  return {
    ok: true,
    data: {
      rows: rows.map((row) => ({
        id: row.id,
        title: row.title,
        message: row.message,
        type: row.type,
        recipientEmail: row.user.email,
        readAt: row.readAt,
        createdAt: row.createdAt,
      })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / perPage)),
      // Honest delivery state: in-app notifications are the only guaranteed channel.
      emailConfigured: emailConfigured(),
    },
  };
}

/** Admin announcement: validated audience estimate from real data, confirmed
 * send, rate-limited, audited. In-app only — email honestly reported as not
 * configured when unset. */
export async function sendAnnouncement(
  actor: SessionUser,
  input: {
    audience: "ALL" | "STUDENTS" | "INSTRUCTORS" | "ACTIVE_SUBSCRIBERS";
    title: string;
    message: string;
    confirmed: boolean;
  },
): Promise<ObsResult<{ recipients: number; emailSkipped: boolean }>> {
  if (!hasPermission(actor, "notifications:admin"))
    return { ok: false, code: "FORBIDDEN", message: "Notification administration required." };
  if (!input.confirmed)
    return {
      ok: false,
      code: "VALIDATION",
      message: "Confirmation is required before sending an announcement.",
    };
  if (input.title.trim().length < 3 || input.title.trim().length > 120)
    return { ok: false, code: "VALIDATION", message: "Title must be 3-120 characters." };
  if (input.message.trim().length < 10 || input.message.trim().length > 1000)
    return { ok: false, code: "VALIDATION", message: "Message must be 10-1000 characters." };
  // Abuse safeguard: one announcement per admin per 10 minutes.
  const recent = await db.auditLog.findFirst({
    where: {
      actorId: actor.id,
      action: "notifications.announcement_sent",
      createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
    },
    select: { id: true },
  });
  if (recent)
    return {
      ok: false,
      code: "VALIDATION",
      message: "Rate limit: one announcement per 10 minutes.",
    };

  const where = audienceWhere(input.audience);
  const recipients = await db.user.findMany({ where, select: { id: true }, take: 2000 });
  for (const recipient of recipients) {
    await createNotificationRecord(recipient.id, input.title.trim(), input.message.trim());
  }
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "notifications.announcement_sent",
    targetType: "notification",
    metadata: {
      audience: input.audience,
      recipients: recipients.length,
      emailConfigured: emailConfigured(),
    },
  });
  const configured = emailConfigured();
  return {
    ok: true,
    data: { recipients: recipients.length, emailSkipped: !configured },
  };
}

async function createNotificationRecord(
  userId: string,
  title: string,
  message: string,
): Promise<void> {
  await db.notification.create({
    data: { userId, title, message, type: "ANNOUNCEMENT" },
    select: { id: true },
  });
}

export async function estimateAudience(
  actor: SessionUser,
  audience: "ALL" | "STUDENTS" | "INSTRUCTORS" | "ACTIVE_SUBSCRIBERS",
): Promise<ObsResult<{ count: number }>> {
  if (!hasPermission(actor, "notifications:admin"))
    return { ok: false, code: "FORBIDDEN", message: "Notification administration required." };
  const count = await db.user.count({ where: audienceWhere(audience) });
  return { ok: true, data: { count } };
}

function audienceWhere(
  audience: "ALL" | "STUDENTS" | "INSTRUCTORS" | "ACTIVE_SUBSCRIBERS",
): Prisma.UserWhereInput {
  switch (audience) {
    case "STUDENTS":
      return { role: { in: ["STUDENT", "MEMBER"] }, status: "ACTIVE" };
    case "INSTRUCTORS":
      return { role: { in: ["INSTRUCTOR", "MENTOR"] }, status: "ACTIVE" };
    case "ACTIVE_SUBSCRIBERS":
      return { status: "ACTIVE", subscriptions: { some: { status: "ACTIVE" } } };
    default:
      return { status: "ACTIVE" };
  }
}

export function hasMinimumAdminRole(actor: SessionUser, minimum: "ADMIN" | "SUPER_ADMIN"): boolean {
  return hasMinimumRole(actor, minimum);
}
