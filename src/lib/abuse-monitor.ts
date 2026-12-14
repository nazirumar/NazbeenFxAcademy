import { createHash } from "node:crypto";
import { logger } from "@/lib/logger";

/**
 * Rate-limit abuse monitoring.
 *
 * When the shared limiter refuses a request, the platform records a security
 * event and (when configured) pings the owner on Telegram. This is deliberately
 * conservative:
 *
 *  - One event per policy+subject per 15 minutes, so an automated attack cannot
 *    flood the security table or the owner's chat.
 *  - A global budget of 6 alerts per 15 minutes; extra breaches are still
 *    recorded as events but do not send more messages.
 *  - The raw limiter key never leaves the process: it can contain an IP address
 *    or user id, so only a truncated SHA-256 subject hash is stored and sent.
 *  - Alerting never throws into the caller: a failed Telegram send or database
 *    write must not change the rate-limit decision.
 *
 * Disabled under NODE_ENV=test: the unit suite exercises the pure builders and
 * the limiter itself, and should not write to the configured database.
 */

export const ABUSE_ALERT_WINDOW_MS = 15 * 60_000;
/** At most this many alerts per window, across all policies. */
export const ABUSE_ALERT_BUDGET = 6;

export interface RateLimitBreach {
  /** The original limiter key. Never stored or logged. */
  key: string;
  limit: number;
  windowMs: number;
  retryAfterSeconds: number;
}

export interface RateLimitAlert {
  policy: string;
  /** Truncated SHA-256 of the limiter key. */
  subject: string;
  limit: number;
  windowSeconds: number;
  retryAfterSeconds: number;
  reviewUrl: string;
}

/** First segment of the limiter key, constrained to safe characters. */
export function policyFromKey(key: string): string {
  const first = key.split(":", 1)[0] ?? "";
  const normalised = first.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return normalised.slice(0, 40) || "unknown";
}

/** Stable, non-reversible correlation id for a limiter key. */
export function hashedSubject(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 12);
}

/**
 * Pure message builder. The subject is already a hex hash and the policy is
 * sanitised, but values are re-checked here so the builder is safe on its own.
 */
export function buildRateLimitAlert(input: RateLimitAlert): string {
  const policy = input.policy.replace(/[^a-z0-9_-]/gi, "").slice(0, 40) || "unknown";
  const subject = input.subject.replace(/[^a-f0-9]/gi, "").slice(0, 12) || "unknown";
  return [
    "🛡️ <b>Rate limit triggered</b>",
    `Policy: <code>${policy}</code>`,
    `Limit: ${input.limit} per ${input.windowSeconds}s`,
    `Subject: <code>${subject}</code> (hashed)`,
    `Retry after: ${input.retryAfterSeconds}s`,
    `Review security events: ${input.reviewUrl}`,
  ].join("\n");
}

/** Per-instance throttle so a burst does not even reach the database. */
const localAlerts = new Map<string, number>();

/** Test utility. */
export function resetAbuseMonitorThrottle(): void {
  localAlerts.clear();
}

function sweepLocalAlerts(now: number): void {
  for (const [key, at] of localAlerts) {
    if (now - at >= ABUSE_ALERT_WINDOW_MS) localAlerts.delete(key);
  }
}

const log = logger.child("abuse-monitor");

/**
 * Records and (optionally) alerts on one refused request. Never throws.
 * Fire-and-forget from `rateLimit()`; callers do not await it.
 */
export async function reportRateLimitExceeded(breach: RateLimitBreach): Promise<void> {
  if (process.env.NODE_ENV === "test") return;

  const policy = policyFromKey(breach.key);
  const subject = hashedSubject(breach.key);
  const throttleKey = `${policy}:${subject}`;
  const now = Date.now();

  const last = localAlerts.get(throttleKey);
  if (last !== undefined && now - last < ABUSE_ALERT_WINDOW_MS) return;
  localAlerts.set(throttleKey, now);
  if (localAlerts.size > 5_000) sweepLocalAlerts(now);

  try {
    const { db } = await import("@/lib/db");
    const since = new Date(now - ABUSE_ALERT_WINDOW_MS);

    // Cross-instance dedupe: the in-memory map only covers one process.
    const existing = await db.securityEvent.findFirst({
      where: { kind: "RATE_LIMIT_HIT", subject, createdAt: { gte: since } },
      select: { id: true },
    });
    if (existing) return;

    await db.securityEvent.create({
      data: {
        kind: "RATE_LIMIT_HIT",
        severity: "WARNING",
        subject,
        detail: [
          `policy=${policy}`,
          `limit=${breach.limit}`,
          `window=${Math.round(breach.windowMs / 1000)}s`,
          `retryAfter=${breach.retryAfterSeconds}s`,
        ].join(" "),
      },
      select: { id: true },
    });

    const recentAlerts = await db.securityEvent.count({
      where: { kind: "RATE_LIMIT_HIT", createdAt: { gte: since } },
    });
    if (recentAlerts > ABUSE_ALERT_BUDGET) return;

    const [{ getAppBaseUrl }, { sendSuperuserMessage }] = await Promise.all([
      import("@/lib/app-url"),
      import("@/lib/telegram"),
    ]);

    await sendSuperuserMessage(
      buildRateLimitAlert({
        policy,
        subject,
        limit: breach.limit,
        windowSeconds: Math.round(breach.windowMs / 1000),
        retryAfterSeconds: breach.retryAfterSeconds,
        reviewUrl: `${getAppBaseUrl()}/admin/security`,
      }),
    );
  } catch (error) {
    // Never include the key: it may identify a person.
    log.warn("rate-limit abuse reporting failed", { policy, error: String(error) });
  }
}
