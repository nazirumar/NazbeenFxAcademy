import { z } from "zod";
import "server-only";
import { logger } from "@/lib/logger";

/**
 * Server environment validation (fail fast).
 *
 * `parseEnv` is a pure function exported for unit tests; `env` is the parsed
 * singleton used across the server. Invalid configuration aborts startup with
 * a readable error instead of surfacing as a cryptic runtime failure later.
 *
 * Optional future-phase variables (payments, AI, storage, email) are declared
 * so that adding them later cannot silently bypass validation.
 */

const postgresUrl = z
  .string()
  .min(1, "DATABASE_URL is required")
  .refine(
    (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
    "DATABASE_URL must be a PostgreSQL connection string (postgresql://...)",
  );

/**
 * Dashboard/`.env` files commonly leave optional keys blank (`KEY=""`). Treat
 * that as unset instead of failing validation and taking the app down.
 */
const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Database
  DATABASE_URL: postgresUrl,

  // Auth.js — REQUIRED. Generate with: openssl rand -base64 32
  AUTH_SECRET: z
    .string()
    .min(32, "AUTH_SECRET must be at least 32 characters (openssl rand -base64 32)"),

  // Encrypts TOTP shared secrets at rest and peppers recovery-code hashes.
  // Optional: falls back to AUTH_SECRET. Set it explicitly to rotate the auth
  // secret without invalidating enrolled authenticators.
  TOTP_ENCRYPTION_KEY: z.preprocess(blankToUndefined, z.string().min(16).optional()),
  AUTH_URL: z.string().url().optional(),
  AUTH_TRUST_HOST: z.stringbool().optional(),

  // OAuth (optional — Google sign-in is enabled only when both id + secret
  // are present). AUTH_GOOGLE_* is Auth.js' documented naming; GOOGLE_* is
  // accepted as an alias for deployments that already use it.
  AUTH_GOOGLE_ID: z.string().min(1).optional(),
  AUTH_GOOGLE_SECRET: z.string().min(1).optional(),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),

  // Owner accounts that are always SUPER_ADMIN (comma-separated, verified
  // emails). The primary owner is baked into src/modules/auth/superuser.ts.
  SUPERUSER_EMAILS: z.string().optional(),

  // Email delivery. SMTP (e.g. Gmail app password) takes precedence when fully
  // configured; otherwise Resend is used when RESEND_API_KEY is set. Without a
  // configured transport the provider is a no-op that logs and reports
  // "not configured" — it never pretends to deliver.
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).optional(),
  SMTP_HOST: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_SECURE: z.stringbool().optional(),
  SMTP_USER: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  SMTP_PASS: z.preprocess(blankToUndefined, z.string().min(1).optional()),

  // Where contact-form submissions are emailed. Never EMAIL_FROM (that is the
  // academy's own sender identity). When unset, submissions are still stored
  // and readable in Admin -> Messages; only the email alert is skipped.
  CONTACT_INBOX_EMAIL: z.preprocess(blankToUndefined, z.string().email().optional()),

  // Telegram owner bot (optional). Token from @BotFather, numeric owner chat
  // id, and the secret Telegram echoes back in X-Telegram-Bot-Api-Secret-Token.
  // Without the secret the webhook refuses updates rather than trusting an
  // unsigned caller; without token + chat id the feature reports itself off.
  TELEGRAM_BOT_TOKEN: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^\d{5,15}:[A-Za-z0-9_-]{20,}$/, "TELEGRAM_BOT_TOKEN must look like 123456789:AA...")
      .optional(),
  ),
  TELEGRAM_SUPERUSER_CHAT_ID: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^-?\d{5,20}$/, "TELEGRAM_SUPERUSER_CHAT_ID must be a numeric chat id")
      .optional(),
  ),
  TELEGRAM_WEBHOOK_SECRET: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(
        /^[A-Za-z0-9_-]{16,256}$/,
        "TELEGRAM_WEBHOOK_SECRET must be 16-256 characters of A-Z, a-z, 0-9, _ or -",
      )
      .optional(),
  ),

  // Web push (VAPID). All three are required to send browser notifications;
  // without them the app reports push as not configured and in-app
  // notifications keep working. Generate with `npx web-push generate-vapid-keys`.
  VAPID_PUBLIC_KEY: z.preprocess(blankToUndefined, z.string().min(20).optional()),
  VAPID_PRIVATE_KEY: z.preprocess(blankToUndefined, z.string().min(20).optional()),
  VAPID_SUBJECT: z.preprocess(
    blankToUndefined,
    z
      .string()
      .refine(
        (value) => value.startsWith("mailto:") || value.startsWith("https://"),
        "VAPID_SUBJECT must be a mailto: address or an https:// URL",
      )
      .optional(),
  ),

  // Public origin. Used for links in outbound email, public metadata and for
  // the URLs an external scheduler has to reach. NEXT_PUBLIC_* is safe to
  // expose; NEXT_PUBLIC_SITE_URL is accepted for older deployments.
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),
  APP_URL: z.string().url().optional(),
  // Injected by Vercel. Used only as a fallback when no public origin is set.
  VERCEL_PROJECT_PRODUCTION_URL: z.string().min(1).optional(),

  // Scheduler. CRON_SECRET authenticates /api/cron/*; the legacy
  // LIVE_REMINDER_CRON_SECRET is still accepted by /api/live/reminders/run.
  // CRON_JOB_ORG_API_KEY is only read by `npm run cron:setup`.
  CRON_SECRET: z.string().min(16).optional(),
  LIVE_REMINDER_CRON_SECRET: z.string().min(1).optional(),
  CRON_JOB_ORG_API_KEY: z.string().min(1).optional(),

  // Payments (future phase)
  PAYSTACK_SECRET_KEY: z.string().min(1).optional(),
  PAYSTACK_PUBLIC_KEY: z.string().min(1).optional(),

  // AI journal assistant (Phase 08) — provider: openai (OpenAI-compatible),
  // groq, local (any OpenAI-compatible local server) or neon (Neon AI
  // Gateway). Credentials are server-only; without configuration the module
  // reports it truthfully. An optional second provider is used as a fallback
  // when the primary fails (e.g. gateway credits exhausted).
  AI_PROVIDER: z.enum(["openai", "groq", "local", "neon"]).optional(),
  AI_API_KEY: z.string().min(1).optional(),
  // Provider-specific aliases accepted when AI_API_KEY is not set.
  GROQ_API_KEY: z.string().min(1).optional(),
  OPENAI_API_KEY: z.string().min(1).optional(),
  AI_BASE_URL: z.string().min(1).optional(),
  AI_MODEL: z.string().min(1).optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).optional(),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(8192).optional(),
  AI_TEMPERATURE: z.coerce.number().min(0).max(1).optional(),
  AI_DAILY_REQUEST_LIMIT: z.coerce.number().int().min(1).max(500).optional(),
  AI_MONTHLY_TOKEN_LIMIT: z.coerce.number().int().min(1000).optional(),
  AI_FALLBACK_PROVIDER: z.enum(["openai", "groq", "local"]).optional(),
  AI_FALLBACK_API_KEY: z.string().min(1).optional(),
  AI_FALLBACK_BASE_URL: z.string().min(1).optional(),
  AI_FALLBACK_MODEL: z.string().min(1).optional(),

  // Neon services (provisioned by `neon init` / `neon deploy`).
  NEON_BRANCH: z.string().min(1).optional(),
  NEON_BRANCH_ID: z.string().min(1).optional(),
  NEON_AI_GATEWAY_BASE_URL: z.string().url().optional(),
  NEON_AI_GATEWAY_TOKEN: z.string().min(1).optional(),
  NEON_AUTH_BASE_URL: z.string().url().optional(),
  NEON_AUTH_JWKS_URL: z.string().url().optional(),
  NEON_AUTH_COOKIE_SECRET: z.string().min(32).optional(),
  NEON_REALTIME_URL: z.string().url().optional(),
  NEON_REALTIME_SECRET: z.string().min(1).optional(),
  NEON_FUNCTION_HOST_SUFFIX: z.string().min(1).optional(),

  // Object storage (Neon Object Storage is S3-compatible; the AWS_* names are
  // what `neon env pull` writes, STORAGE_* remain supported aliases).
  STORAGE_ENDPOINT: z.string().min(1).optional(),
  STORAGE_REGION: z.string().min(1).optional(),
  STORAGE_BUCKET: z.string().min(1).optional(),
  STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  AWS_ENDPOINT_URL_S3: z.string().min(1).optional(),
  AWS_REGION: z.string().min(1).optional(),
  AWS_ACCESS_KEY_ID: z.string().min(1).optional(),
  AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),

  // Development flags
  SEED_DEMO_DATA: z.stringbool().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(
      `Invalid environment configuration:\n${issues
        .map((issue) => `  - ${issue}`)
        .join("\n")}\nFix .env (see .env.example) before starting the app.`,
    );
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

/** Pure validation entry point — exported for unit tests. */
export function parseEnv(raw: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
    );
    throw new EnvValidationError(issues);
  }
  return result.data;
}

let cached: ServerEnv | undefined;

/** Parse-once accessor. Throws EnvValidationError on invalid configuration. */
export function getEnv(): ServerEnv {
  cached ??= parseEnv(process.env as Record<string, string | undefined>);
  return cached;
}

// Fail fast: importing this module validates the environment.
export const env: ServerEnv = getEnv();

if (env.NODE_ENV === "development") {
  logger.debug("environment validated", {
    nodeEnv: env.NODE_ENV,
    logLevel: env.LOG_LEVEL,
  });
}
