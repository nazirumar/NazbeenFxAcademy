import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/modules/auth/roles";
import { logger } from "@/lib/logger";
import { BRAND_COLOR_TOKENS, BRAND_FONT_PRESETS, BRAND_THEME_MODES } from "@/modules/brand/config";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 14 — platform settings, feature flags and data exports.
 * Settings/flags are DB-backed, audited on every change and evaluated
 * server-side. Exports run with permission checks, redaction and CSV
 * formula-injection protection; every generation and download is audited.
 */

const log = logger.child("admin:platform");

export type PlatformResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

// --- Settings --------------------------------------------------------------------

export interface SettingDefinition {
  key: string;
  label: string;
  description: string;
  valueType: "text" | "bool" | "int";
  defaultValue: string;
  critical?: boolean;
}

export const SETTING_DEFINITIONS: SettingDefinition[] = [
  { key: "platform.display_name", label: "Platform display name", description: "Shown in the public site footer and its copyright line.", valueType: "text", defaultValue: "Nazbeen Academy" },
  { key: "platform.tagline", label: "Tagline", description: "Short brand tagline used in public marketing copy where configured.", valueType: "text", defaultValue: "Learn the market. Master your process." },
  { key: "platform.description", label: "Site description", description: "Default public description used for marketing/SEO fallbacks. Keep it factual and education-only.", valueType: "text", defaultValue: "Nazbeen Academy is a structured Forex education platform — courses, learning paths, market analysis practice, a trading simulator, journaling and risk-management tools. Built for discipline, not hype." },
  { key: "platform.support_email", label: "Support contact", description: "Support address shown to visitors in the public site footer and used as a contact inbox fallback when configured.", valueType: "text", defaultValue: "" },
  { key: "platform.contact_email", label: "Contact inbox override", description: "Optional inbox address for contact-form alerts. Leave empty to use the configured environment inbox or support contact.", valueType: "text", defaultValue: "" },
  { key: "platform.social_x_url", label: "X (Twitter) URL", description: "Public X profile URL. Leave empty to hide the social link.", valueType: "text", defaultValue: "" },
  { key: "platform.social_youtube_url", label: "YouTube URL", description: "Public YouTube channel URL. Leave empty to hide the social link.", valueType: "text", defaultValue: "" },
  { key: "platform.social_instagram_url", label: "Instagram URL", description: "Public Instagram profile URL. Leave empty to hide the social link.", valueType: "text", defaultValue: "" },
  { key: "platform.social_telegram_url", label: "Telegram URL", description: "Public Telegram channel/group URL. Leave empty to hide the social link.", valueType: "text", defaultValue: "" },
  { key: "platform.default_timezone", label: "Default timezone", description: "IANA timezone used when none is specified.", valueType: "text", defaultValue: "UTC" },
  { key: "platform.default_currency", label: "Default currency", description: "ISO code applied to new mentorship programs when none is chosen.", valueType: "text", defaultValue: "USD" },
  { key: "platform.registration_open", label: "Registration open", description: "When false, new sign-ups are disabled.", valueType: "bool", defaultValue: "true" },
  { key: "platform.maintenance_notice", label: "Maintenance notice", description: "Shown on the platform when non-empty.", valueType: "text", defaultValue: "" },
  { key: "platform.cms_enabled", label: "CMS enabled", description: "Enables DB-backed CMS pages and the media library. Deploy the additive CMS migration first; until then this stays safely off.", valueType: "bool", defaultValue: "false" },
  // Brand identity (DB-backed, safe tokens/URLs only; managed in /admin/brand).
  { key: "brand.logo_asset_id", label: "Primary logo media asset", description: "Media asset id for the primary logo. Leave empty to use the built-in logo.", valueType: "text", defaultValue: "" },
  { key: "brand.logo_dark_asset_id", label: "Dark logo media asset", description: "Optional dark-mode logo media asset id. Leave empty to use the primary logo.", valueType: "text", defaultValue: "" },
  { key: "brand.favicon_asset_id", label: "Favicon media asset", description: "Optional favicon image media asset id. Leave empty to use the default favicon.", valueType: "text", defaultValue: "" },
  { key: "brand.og_image_asset_id", label: "Default social image media asset", description: "Optional default Open Graph/social image media asset id. Leave empty for the built-in social image.", valueType: "text", defaultValue: "" },
  { key: "brand.primary_color", label: "Primary brand color", description: "Safe predefined primary color token (emerald, gold, blue, slate).", valueType: "text", defaultValue: "emerald" },
  { key: "brand.accent_color", label: "Accent brand color", description: "Safe predefined accent color token (emerald, gold, blue, slate).", valueType: "text", defaultValue: "emerald" },
  { key: "brand.font_preset", label: "Font preset", description: "Safe predefined font preset (geist, system).", valueType: "text", defaultValue: "geist" },
  { key: "brand.theme_mode_default", label: "Default theme mode", description: "Default public theme mode: dark, light, or system.", valueType: "text", defaultValue: "dark" },
];

export async function getSettings(actor: SessionUser): Promise<PlatformResult<{ key: string; value: string; valueType: string; label: string; description: string; updatedAt: Date }[]>> {
  if (!hasPermission(actor, "platform:settings")) return { ok: false, code: "FORBIDDEN", message: "Settings access required." };
  const stored = await db.platformSetting.findMany();
  const byKey = new Map(stored.map((row) => [row.key, row]));
  return {
    ok: true,
    data: SETTING_DEFINITIONS.map((definition) => {
      const row = byKey.get(definition.key);
      return {
        key: definition.key,
        value: row?.value ?? definition.defaultValue,
        valueType: row?.valueType ?? definition.valueType,
        label: definition.label,
        description: definition.description,
        updatedAt: row?.updatedAt ?? new Date(0),
      };
    }),
  };
}

export async function getSettingValue(key: string): Promise<string | null> {
  const row = await db.platformSetting.findUnique({ where: { key }, select: { value: true } });
  if (row) return row.value;
  return SETTING_DEFINITIONS.find((definition) => definition.key === key)?.defaultValue ?? null;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export async function setSetting(actor: SessionUser, input: { key: string; value: string; criticalConfirmation?: string }): Promise<PlatformResult<{ key: string }>> {
  if (!hasPermission(actor, "settings:manage")) return { ok: false, code: "FORBIDDEN", message: "Settings management required (SUPER_ADMIN)." };
  const definition = SETTING_DEFINITIONS.find((row) => row.key === input.key);
  if (!definition) return { ok: false, code: "NOT_FOUND", message: "Unknown setting key." };
  if (definition.valueType === "bool" && !["true", "false"].includes(input.value)) return { ok: false, code: "VALIDATION", message: "Boolean settings accept true or false." };
  if (definition.valueType === "int" && !/^-?\d+$/.test(input.value)) return { ok: false, code: "VALIDATION", message: "Integer settings accept whole numbers." };
  if (definition.valueType === "text" && input.value.length > 500) return { ok: false, code: "VALIDATION", message: "Text settings accept up to 500 characters." };
  const value = input.value.trim();
  if (definition.key === "platform.default_timezone" && value) {
    try { new Intl.DateTimeFormat("en", { timeZone: value }); } catch { return { ok: false, code: "VALIDATION", message: "Provide a valid IANA timezone." }; }
  }
  if ((definition.key === "platform.support_email" || definition.key === "platform.contact_email") && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return { ok: false, code: "VALIDATION", message: "Provide a valid email address, or leave it empty." };
  }
  if (definition.key.startsWith("platform.social_") && value && !isValidHttpUrl(value)) {
    return { ok: false, code: "VALIDATION", message: "Provide a valid http(s) URL, or leave it empty." };
  }
  // Brand identity is limited to predefined tokens and opaque media ids. No
  // raw CSS, font stack, script or arbitrary URL can be stored through these keys.
  if (definition.key.startsWith("brand.") && definition.key.endsWith("_asset_id") && value && !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) {
    return { ok: false, code: "VALIDATION", message: "Use a media asset id from the Media Library, or leave it empty." };
  }
  if ((definition.key === "brand.primary_color" || definition.key === "brand.accent_color") && !BRAND_COLOR_TOKENS.includes(value as (typeof BRAND_COLOR_TOKENS)[number])) {
    return { ok: false, code: "VALIDATION", message: "Choose a predefined brand color token." };
  }
  if (definition.key === "brand.font_preset" && !BRAND_FONT_PRESETS.includes(value as (typeof BRAND_FONT_PRESETS)[number])) {
    return { ok: false, code: "VALIDATION", message: "Choose a predefined font preset." };
  }
  if (definition.key === "brand.theme_mode_default" && !BRAND_THEME_MODES.includes(value as (typeof BRAND_THEME_MODES)[number])) {
    return { ok: false, code: "VALIDATION", message: "Choose dark, light or system." };
  }
  if (definition.critical && (input.criticalConfirmation ?? "") !== "CONFIRM") {
    return { ok: false, code: "VALIDATION", message: "Critical settings require typing CONFIRM to apply." };
  }
  await db.platformSetting.upsert({
    where: { key: definition.key },
    create: { key: definition.key, value, valueType: definition.valueType, updatedById: actor.id },
    update: { value, valueType: definition.valueType, updatedById: actor.id },
    select: { key: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "settings.updated", targetType: "platformSetting", targetId: definition.key, metadata: { value: definition.key === "platform.maintenance_notice" ? value.slice(0, 120) : value } });
  return { ok: true, data: { key: definition.key } };
}

// --- Feature flags ------------------------------------------------------------------

export async function listFlags(actor: SessionUser): Promise<PlatformResult<{ key: string; description: string | null; enabled: boolean; roles: string[]; updatedById: string | null; updatedAt: Date }[]>> {
  if (!hasPermission(actor, "platform:settings")) return { ok: false, code: "FORBIDDEN", message: "Settings access required." };
  const flags = await db.featureFlag.findMany({ orderBy: { key: "asc" }, take: 200 });
  return {
    ok: true,
    data: flags.map((flag) => ({ key: flag.key, description: flag.description, enabled: flag.enabled, roles: flag.roles, updatedById: flag.updatedById, updatedAt: flag.updatedAt })),
  };
}

/** Server-side evaluation — the ONLY supported read path for protected code. */
export async function isFlagEnabled(key: string, userRole?: string): Promise<boolean> {
  try {
    const flag = await db.featureFlag.findUnique({ where: { key }, select: { enabled: true, roles: true } });
    if (!flag || !flag.enabled) return false;
    if (flag.roles.length === 0) return true;
    return userRole ? flag.roles.includes(userRole) : false;
  } catch (error) {
    log.warn("flag evaluation failed — defaulting to disabled", { key, error: String(error) });
    return false;
  }
}

export async function upsertFlag(
  actor: SessionUser,
  input: { key: string; description?: string; enabled: boolean; roles?: string[]; criticalConfirmation?: string },
): Promise<PlatformResult<{ key: string }>> {
  if (!hasPermission(actor, "flags:manage")) return { ok: false, code: "FORBIDDEN", message: "Flag management required (SUPER_ADMIN)." };
  if (!/^[a-z0-9_.-]{3,60}$/.test(input.key)) return { ok: false, code: "VALIDATION", message: "Flag keys use 3-60 chars of a-z 0-9 . - _" };
  const validRoles = ["STUDENT", "MEMBER", "MENTOR", "INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"];
  const roles = (input.roles ?? []).filter((role) => validRoles.includes(role));
  const existing = await db.featureFlag.findUnique({ where: { key: input.key }, select: { enabled: true } });
  // Enabling a previously disabled flag is treated as critical: explicit confirmation.
  if (input.enabled && existing && !existing.enabled && (input.criticalConfirmation ?? "") !== "CONFIRM") {
    return { ok: false, code: "VALIDATION", message: "Enabling a disabled flag requires typing CONFIRM." };
  }
  await db.featureFlag.upsert({
    where: { key: input.key },
    create: { key: input.key, description: input.description?.trim() || null, enabled: input.enabled, roles, createdById: actor.id, updatedById: actor.id },
    update: { ...(input.description !== undefined ? { description: input.description.trim() || null } : {}), enabled: input.enabled, roles, updatedById: actor.id },
    select: { key: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: existing ? "feature_flag.updated" : "feature_flag.created", targetType: "featureFlag", targetId: input.key, metadata: { enabled: input.enabled, roles } });
  return { ok: true, data: { key: input.key } };
}

export async function flagHistory(actor: SessionUser, key: string): Promise<PlatformResult<{ id: string; action: string; actorEmail: string | null; createdAt: Date; metadata: unknown }[]>> {
  if (!hasPermission(actor, "flags:manage")) return { ok: false, code: "FORBIDDEN", message: "Flag management required (SUPER_ADMIN)." };
  const entries = await db.auditLog.findMany({ where: { action: { in: ["feature_flag.updated", "feature_flag.created"] }, targetId: key }, orderBy: { createdAt: "desc" }, take: 50 });
  return { ok: true, data: entries.map((entry) => ({ id: entry.id, action: entry.action, actorEmail: entry.actorEmail, createdAt: entry.createdAt, metadata: entry.metadata })) };
}

// --- Exports -------------------------------------------------------------------------

const EXPORT_KINDS = ["users", "enrollments", "payments", "refunds", "subscriptions", "mentorship", "audit", "moderation"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** CSV formula-injection protection: prefix risky leading characters. */
export function sanitizeCsvCell(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

function csvEscape(value: string): string {
  const sanitized = sanitizeCsvCell(value);
  if (/[",\n]/.test(sanitized)) return `"${sanitized.replaceAll('"', '""')}"`;
  return sanitized;
}

function redactEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  return `${local.slice(0, 2)}***@${domain.slice(0, 1)}***`;
}

/** Builds the export rows for a kind — column whitelist, redaction applied. */
async function buildExportRows(kind: ExportKind, filters: { from?: Date; to?: Date; status?: string }): Promise<{ headers: string[]; rows: string[][] }> {
  const dateFilter = { ...(filters.from || filters.to ? { createdAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {}) };
  switch (kind) {
    case "users": {
      const users = await db.user.findMany({ where: dateFilter, select: { id: true, email: true, name: true, role: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5000 });
      return {
        headers: ["id", "email_redacted", "name", "role", "status", "created_at"],
        rows: users.map((user) => [user.id, redactEmail(user.email), user.name ?? "", user.role, user.status, user.createdAt.toISOString()]),
      };
    }
    case "enrollments": {
      const rows = await db.courseEnrollment.findMany({ where: { ...(filters.from || filters.to ? { enrolledAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {}) }, select: { id: true, userId: true, courseId: true, status: true, progress: true, enrolledAt: true }, orderBy: { enrolledAt: "desc" }, take: 5000 });
      return { headers: ["id", "user_id", "course_id", "status", "progress", "enrolled_at"], rows: rows.map((row) => [row.id, row.userId, row.courseId, row.status, String(row.progress), row.enrolledAt.toISOString()]) };
    }
    case "payments": {
      const rows = await db.payment.findMany({ where: { ...dateFilter, ...(filters.status ? { status: filters.status as never } : {}) }, select: { id: true, userId: true, reference: true, amountMinor: true, currency: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5000 });
      return { headers: ["id", "user_id", "reference", "amount_minor", "currency", "status", "created_at"], rows: rows.map((row) => [row.id, row.userId, row.reference, String(row.amountMinor), row.currency, row.status, row.createdAt.toISOString()]) };
    }
    case "refunds": {
      const rows = await db.refund.findMany({ where: dateFilter, select: { id: true, paymentId: true, amountMinor: true, currency: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5000 });
      return { headers: ["id", "payment_id", "amount_minor", "currency", "status", "created_at"], rows: rows.map((row) => [row.id, row.paymentId, String(row.amountMinor), row.currency, row.status, row.createdAt.toISOString()]) };
    }
    case "subscriptions": {
      const rows = await db.subscription.findMany({ where: dateFilter, select: { id: true, userId: true, planId: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5000 });
      return { headers: ["id", "user_id", "plan_id", "status", "created_at"], rows: rows.map((row) => [row.id, row.userId, row.planId, row.status, row.createdAt.toISOString()]) };
    }
    case "mentorship": {
      const rows = await db.mentorshipEnrollment.findMany({ where: { ...(filters.from || filters.to ? { enrolledAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {}) }, select: { id: true, programId: true, userId: true, status: true, enrolledAt: true }, orderBy: { enrolledAt: "desc" }, take: 5000 });
      return { headers: ["id", "program_id", "user_id", "status", "enrolled_at"], rows: rows.map((row) => [row.id, row.programId, row.userId, row.status, row.enrolledAt.toISOString()]) };
    }
    case "audit": {
      const rows = await db.auditLog.findMany({ where: dateFilter, select: { id: true, actorEmail: true, action: true, targetType: true, targetId: true, outcome: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5000 });
      return { headers: ["id", "actor_email", "action", "target_type", "target_id", "outcome", "created_at"], rows: rows.map((row) => [row.id, row.actorEmail ?? "", row.action, row.targetType ?? "", row.targetId ?? "", row.outcome, row.createdAt.toISOString()]) };
    }
    case "moderation": {
      const rows = await db.communityReport.findMany({ where: dateFilter, select: { id: true, reason: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5000 });
      return { headers: ["id", "reason", "status", "created_at"], rows: rows.map((row) => [row.id, csvEscape(row.reason), row.status, row.createdAt.toISOString()]) };
    }
    default:
      return { headers: [], rows: [] };
  }
}

function rowsToCsv(headers: string[], rows: string[][]): string {
  return [headers.map(csvEscape).join(","), ...rows.map((row) => row.map(csvEscape).join(","))].join("\n");
}

function rowsToJson(headers: string[], rows: string[][]): string {
  return JSON.stringify(rows.map((row) => Object.fromEntries(row.map((cell, index) => [headers[index]!, cell]))), null, 2);
}

export async function createExportJob(
  actor: SessionUser,
  input: { kind: ExportKind; format: "CSV" | "JSON"; from?: string; to?: string; status?: string },
): Promise<PlatformResult<{ id: string }>> {
  if (!hasPermission(actor, "reports:export")) return { ok: false, code: "FORBIDDEN", message: "Export permission required." };
  if (!EXPORT_KINDS.includes(input.kind)) return { ok: false, code: "VALIDATION", message: "Unknown report kind." };
  // Audit exports require the stricter, dedicated permission.
  if (input.kind === "audit" && !hasPermission(actor, "audit:export")) {
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "reports.export_denied", targetType: "exportJob", metadata: { kind: input.kind }, outcome: "DENIED" });
    return { ok: false, code: "FORBIDDEN", message: "Audit exports require audit:export (SUPER_ADMIN)." };
  }
  const from = input.from ? new Date(input.from) : undefined;
  const to = input.to ? new Date(input.to) : undefined;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) return { ok: false, code: "VALIDATION", message: "Invalid date filter." };
  const filtersJson = { from: from?.toISOString(), to: to?.toISOString(), status: input.status };
  const job = await db.exportJob.create({
    data: { kind: input.kind, format: input.format, requestedById: actor.id, filters: filtersJson, status: "PENDING" },
    select: { id: true },
  });
  try {
    const { headers, rows } = await buildExportRows(input.kind, { from, to, status: input.status });
    const content = input.format === "CSV" ? rowsToCsv(headers, rows) : rowsToJson(headers, rows);
    await db.exportJob.update({ where: { id: job.id }, data: { status: "COMPLETED", content, rowCount: rows.length, completedAt: new Date() }, select: { id: true } });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "reports.export_generated", targetType: "exportJob", targetId: job.id, metadata: { kind: input.kind, format: input.format, rows: rows.length } });
    return { ok: true, data: { id: job.id } };
  } catch (error) {
    await db.exportJob.update({ where: { id: job.id }, data: { status: "FAILED", error: "Generation failed (details withheld)", completedAt: new Date() }, select: { id: true } }).catch(() => undefined);
    log.error("export generation failed", { kind: input.kind, error: String(error) });
    return { ok: false, code: "CONFLICT", message: "Export generation failed — the job is marked FAILED." };
  }
}

export async function listExportJobs(actor: SessionUser): Promise<PlatformResult<{ id: string; kind: string; format: string; status: string; rowCount: number | null; createdAt: Date; completedAt: Date | null; requestedByEmail: string }[]>> {
  if (!hasPermission(actor, "reports:export")) return { ok: false, code: "FORBIDDEN", message: "Export permission required." };
  const jobs = await db.exportJob.findMany({ include: { requestedBy: { select: { email: true } } }, orderBy: { createdAt: "desc" }, take: 50 });
  return {
    ok: true,
    data: jobs.map((job) => ({ id: job.id, kind: job.kind, format: job.format, status: job.status, rowCount: job.rowCount, createdAt: job.createdAt, completedAt: job.completedAt, requestedByEmail: job.requestedBy.email })),
  };
}

/** Download: permission re-checked; the download itself is audited. */
export async function readExportJob(actor: SessionUser, jobId: string): Promise<PlatformResult<{ kind: string; format: string; content: string; rowCount: number | null }>> {
  if (!hasPermission(actor, "reports:export")) return { ok: false, code: "FORBIDDEN", message: "Export permission required." };
  const job = await db.exportJob.findUnique({ where: { id: jobId }, select: { id: true, kind: true, format: true, content: true, rowCount: true, status: true, requestedById: true } });
  if (!job || job.status !== "COMPLETED" || !job.content) return { ok: false, code: "NOT_FOUND", message: "Export not available." };
  if (job.kind === "audit" && !hasPermission(actor, "audit:export")) return { ok: false, code: "FORBIDDEN", message: "Audit exports require audit:export." };
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "reports.export_downloaded", targetType: "exportJob", targetId: job.id, metadata: { kind: job.kind, format: job.format } });
  return { ok: true, data: { kind: job.kind, format: job.format, content: job.content, rowCount: job.rowCount } };
}
