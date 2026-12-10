/**
 * In-memory fixed-window rate limiting for auth and other sensitive endpoints.
 *
 * Scope: single server instance, in-memory. This protects the dev environment
 * and small single-node deployments. Horizontal deployments must back this
 * with a shared store (e.g. Redis) — tracked in docs/roadmap.md.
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

const buckets = new Map<string, Bucket>();

function sweep(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function rateLimit(key: string, { limit, windowMs }: RateLimitOptions): RateLimitResult {
  const now = Date.now();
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

/** Test utility: clears all buckets. */
export function resetRateLimits(): void {
  buckets.clear();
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
