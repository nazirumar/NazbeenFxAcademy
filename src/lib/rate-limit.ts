import { logger } from "@/lib/logger";

/**
 * Fixed-window rate limiting shared across server instances.
 *
 * Why this exists: an in-memory Map only limits the process that happens to
 * receive the request. On a serverless deployment (Vercel) every instance has
 * its own buckets, so a client can multiply the effective limit and a cold
 * start clears it entirely.
 *
 * Drivers (chosen per deployment, never guessed silently):
 *  - `postgres` — default in production. Fixed-window counters live in the
 *    `rate_limit_buckets` table, incremented with a single atomic upsert, so
 *    every instance sees the same count. Uses the existing DATABASE_URL; no
 *    extra service.
 *  - `upstash` — used when UPSTASH_REDIS_REST_URL/TOKEN (or Vercel KV
 *    KV_REST_API_URL/TOKEN) are set. Lowest latency and no database writes.
 *  - `memory` — default in development and tests; single process only.
 *
 * If the shared store is unreachable the limiter falls back to the in-memory
 * driver and logs a warning: the alternative (fail closed) would turn a
 * transient database hiccup into a login outage. While degraded, limits are
 * per-instance again — the log line says so.
 */

export interface RateLimitOptions {
  /** Maximum number of allowed events per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Seconds until the window resets (for Retry-After semantics). */
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export type RateLimitDriver = "memory" | "postgres" | "upstash";

const log = logger.child("rate-limit");

const buckets = new Map<string, Bucket>();

function sweep(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

/**
 * Resolves the driver from the environment. Read per call (not cached) so tests
 * and admin tooling can observe a deployment change without a restart; reading
 * process.env is cheap.
 *
 * Tests keep the zero-dependency memory driver because NODE_ENV is "test";
 * production and preview deployments default to Postgres, which needs no new
 * account. Set RATE_LIMIT_DRIVER explicitly to override (documented in
 * .env.example).
 */
export function resolveRateLimitDriver(): RateLimitDriver {
  const explicit = process.env.RATE_LIMIT_DRIVER?.trim().toLowerCase();
  if (explicit === "memory" || explicit === "postgres" || explicit === "upstash") {
    return explicit;
  }
  if (upstashConfig()) return "upstash";
  return process.env.NODE_ENV === "production" ? "postgres" : "memory";
}

function upstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

function memoryLimit(key: string, { limit, windowMs }: RateLimitOptions, now: number): RateLimitResult {
  if (buckets.size > 10_000) sweep(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: limit - existing.count,
    retryAfterSeconds: 0,
  };
}

function fixedWindow(now: number, windowMs: number): { windowStart: number; resetAt: number } {
  const windowStart = Math.floor(now / windowMs) * windowMs;
  return { windowStart, resetAt: windowStart + windowMs };
}

function fromCount(
  count: number,
  { limit }: RateLimitOptions,
  resetAt: number,
  now: number,
): RateLimitResult {
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
  if (count > limit) {
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  return { allowed: true, remaining: Math.max(0, limit - count), retryAfterSeconds: 0 };
}

/** Clears expired counter rows on roughly 1 in 200 calls. */
let postgresCalls = 0;

async function postgresLimit(
  key: string,
  options: RateLimitOptions,
  now: number,
): Promise<RateLimitResult> {
  const { windowStart, resetAt } = fixedWindow(now, options.windowMs);
  const { db } = await import("@/lib/db");

  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "rate_limit_buckets" ("key", "windowStart", "count", "expiresAt")
    VALUES (${key}, ${BigInt(windowStart)}, 1, ${new Date(resetAt)})
    ON CONFLICT ("key", "windowStart")
    DO UPDATE SET "count" = "rate_limit_buckets"."count" + 1
    RETURNING "count"
  `;

  const count = Number(rows[0]?.count);
  if (!Number.isFinite(count) || count < 1) throw new Error("rate_limit_increment_failed");

  postgresCalls += 1;
  if (postgresCalls % 200 === 0) {
    await db.rateLimitBucket
      .deleteMany({ where: { expiresAt: { lt: new Date(now) } } })
      .catch(() => undefined);
  }

  return fromCount(count, options, resetAt, now);
}

async function upstashLimit(
  key: string,
  options: RateLimitOptions,
  now: number,
  config: { url: string; token: string },
): Promise<RateLimitResult> {
  const { windowStart, resetAt } = fixedWindow(now, options.windowMs);
  const redisKey = `nazbeen:ratelimit:${key}:${windowStart}`;

  // Pipeline: increment, then set the TTL only if it does not exist yet.
  const response = await fetch(`${config.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", redisKey],
      ["PEXPIRE", redisKey, String(options.windowMs + 60_000), "NX"],
    ]),
    cache: "no-store",
    signal: AbortSignal.timeout(2_500),
  });

  if (!response.ok) throw new Error(`rate_limit_upstash_${response.status}`);

  const payload = (await response.json()) as Array<{ result?: number; error?: string }>;
  if (payload[0]?.error) throw new Error("rate_limit_upstash_error");

  const count = Number(payload[0]?.result);
  if (!Number.isFinite(count) || count < 1) throw new Error("rate_limit_upstash_invalid");

  return fromCount(count, options, resetAt, now);
}

/** Throttles the degradation warning so a database blip cannot flood logs. */
let lastFallbackLogAt = 0;

/**
 * Records one event for `key` and reports whether it is allowed.
 *
 * Async because the shared drivers perform I/O. Call sites must `await` it.
 */
export async function rateLimit(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
  const now = Date.now();
  const driver = resolveRateLimitDriver();

  let result: RateLimitResult;
  try {
    if (driver === "postgres") {
      result = await postgresLimit(key, options, now);
    } else if (driver === "upstash") {
      const config = upstashConfig();
      result = config
        ? await upstashLimit(key, options, now, config)
        : memoryLimit(key, options, now);
    } else {
      result = memoryLimit(key, options, now);
    }
  } catch (error) {
    const nowMs = Date.now();
    if (nowMs - lastFallbackLogAt > 60_000) {
      lastFallbackLogAt = nowMs;
      log.warn("shared rate-limit store unavailable; falling back to per-instance limits", {
        driver,
        error: String(error),
      });
    }
    result = memoryLimit(key, options, now);
  }

  if (!result.allowed) {
    // Abuse monitoring is fire-and-forget: a slow database or Telegram outage
    // must never change the rate-limit decision or delay the refusal. It is
    // throttled per policy+subject and budgets global alerts internally.
    try {
      const { reportRateLimitExceeded } = await import("@/lib/abuse-monitor");
      void reportRateLimitExceeded({
        key,
        limit: options.limit,
        windowMs: options.windowMs,
        retryAfterSeconds: result.retryAfterSeconds,
      });
    } catch {
      // Monitoring is best-effort by design.
    }
  }

  return result;
}

/** Test utility: clears in-memory buckets (shared-store rows are not touched). */
export function resetRateLimits(): void {
  buckets.clear();
  postgresCalls = 0;
  lastFallbackLogAt = 0;
}

/** Preconfigured policies used by auth server actions.
 *
 * `AUTH_LOGIN_RATE_LIMIT` and `AUTH_REGISTER_RATE_LIMIT` allow raising the
 * ceilings for load tests and the E2E suite (many logins/registrations from
 * one IP by design). They are read once at module load; production keeps the
 * defaults by simply not setting them.
 */
export const AUTH_RATE_LIMITS = {
  login: {
    limit: Number(process.env.AUTH_LOGIN_RATE_LIMIT ?? 10) || 10,
    windowMs: 5 * 60_000,
  },
  register: {
    limit: Number(process.env.AUTH_REGISTER_RATE_LIMIT ?? 5) || 5,
    windowMs: 30 * 60_000,
  },
  forgotPassword: { limit: 5, windowMs: 30 * 60_000 },
  resetPassword: { limit: 10, windowMs: 30 * 60_000 },
  verifyEmail: { limit: 15, windowMs: 30 * 60_000 },
  resendVerification: { limit: 5, windowMs: 30 * 60_000 },
  changePassword: { limit: 5, windowMs: 30 * 60_000 },
  changeEmail: { limit: 5, windowMs: 30 * 60_000 },
  deleteAccount: { limit: 3, windowMs: 60 * 60_000 },
  // Second login step (authenticator/recovery code entry).
  twoFactorLogin: { limit: 10, windowMs: 5 * 60_000 },
  // Enrolling, disabling and regenerating recovery codes.
  twoFactorManage: { limit: 5, windowMs: 30 * 60_000 },
} as const;

/**
 * Policies for authenticated /api/me endpoints. Numeric limits can be
 * overridden per deployment via RATE_LIMIT_* environment variables (names in
 * .env.example) — useful for load profiles and test environments.
 */
function limitWithEnvOverride(name: string, fallback: number): number {
  const raw = process.env[`RATE_LIMIT_${name.toUpperCase()}`];
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const apiLimitSpecs = {
  studySession: 40,
  goalMutate: 30,
  notificationMutate: 60,
  preferencesMutate: 30,
  profileMutate: 20,
  toolsPresets: 60,
  toolsCalendar: 30,
  toolsNews: 60,
  journalTradeWrite: 120,
  journalMutate: 60,
  journalImport: 5,
  aiChat: 20,
  aiGenerate: 10,
  aiMutate: 40,
  journalUpload: 30,
  journalExport: 10,
  marketPractice: 180,
  // Phase 10 — community (per-user, per-hour)
  communityThread: 10,
  communityPost: 40,
  communityMutate: 120,
  communityReact: 120,
  communityReport: 15,
  communityProfile: 10,
  // Phase 11 — live learning (per-user, per-hour)
  liveRegister: 40,
  liveMutate: 60,
  liveJoin: 30,
  liveFeedback: 20,
  liveUpload: 30,
  // Phase 17 — PWA web push
  pushSubscribe: 20,
  pushTest: 5,
} as const;

export const API_RATE_LIMITS = Object.fromEntries(
  Object.entries(apiLimitSpecs).map(([name, fallback]) => [
    name,
    { limit: limitWithEnvOverride(name, fallback), windowMs: 60 * 60_000 },
  ]),
) as Record<keyof typeof apiLimitSpecs, { limit: number; windowMs: number }>;
