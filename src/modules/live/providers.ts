import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { LiveProviderKind } from "@prisma/client";

/**
 * Meeting provider layer (Phase 11).
 *
 * Driver 1 — EXTERNAL_LINK (implemented): the instructor/admin configures a
 * meeting URL from an approved provider; the URL is validated against the
 * provider's allowlist of domains and never rendered into page source (the
 * join flow redirects through an access-checked route).
 *
 * Driver 2 — API/OAuth (interface only): creation/attendance-import adapters
 * would implement the same interface. They require documented, configured
 * credentials (LIVE_PROVIDER_* env) — none are configured, so every API
 * driver call returns an honest "not configured" result instead of simulating.
 *
 * Driver 3 — EMBEDDED (implemented for allowlisted self-hostable providers
 * such as Jitsi): the meeting page embeds an iframe ONLY for providers whose
 * kind is EMBEDDED and whose host is on the allowlist. Provider restrictions
 * (e.g. Zoom's no-iframe policy) are respected by never embedding them.
 */

export type ProviderResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export interface JoinResolution {
  mode: "REDIRECT" | "EMBED";
  url: string;
  providerName: string;
  instructions: string | null;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function domainAllowed(host: string, allowedDomains: string[]): boolean {
  if (allowedDomains.length === 0) return true;
  return allowedDomains.some((domain) => host === domain.toLowerCase() || host.endsWith(`.${domain.toLowerCase()}`));
}

/** Validates a meeting URL against the provider allowlist (https only). */
export function validateMeetingUrl(url: string, provider: { allowedDomains: string[]; kind: LiveProviderKind } | null): string | null {
  if (!/^https:\/\/[^\s]+$/.test(url)) return "Meeting links must use https.";
  if (provider && provider.allowedDomains.length > 0) {
    const host = hostOf(url);
    if (!host || !domainAllowed(host, provider.allowedDomains)) {
      return `The link host is not on ${provider.kind === "EMBEDDED" ? "the embed allowlist" : "this provider's approved domains"}.`;
    }
  }
  return null;
}

/** Resolves the join outcome for a validated, authorized viewer. */
export async function resolveJoin(
  sessionId: string,
): Promise<ProviderResult<JoinResolution>> {
  const session = await db.liveSession.findUnique({
    where: { id: sessionId },
    include: { provider: { select: { name: true, kind: true, allowedDomains: true, enabled: true } } },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!session.meetingUrl) {
    return { ok: false, code: "CONFLICT", message: "No meeting link has been configured for this session yet." };
  }
  if (session.provider && !session.provider.enabled) {
    return { ok: false, code: "CONFLICT", message: "The configured meeting provider is disabled." };
  }
  const problem = validateMeetingUrl(session.meetingUrl, session.provider);
  if (problem) return { ok: false, code: "VALIDATION", message: problem };

  const kind = session.provider?.kind ?? "EXTERNAL_LINK";
  const host = hostOf(session.meetingUrl)!;
  const embeddable = kind === "EMBEDDED" && domainAllowed(host, session.provider?.allowedDomains ?? []);
  return {
    ok: true,
    data: {
      mode: embeddable ? "EMBED" : "REDIRECT",
      url: session.meetingUrl,
      providerName: session.provider?.name ?? "External meeting link",
      instructions: session.meetingInstructions,
    },
  };
}

/** Provider CRUD (admin). */
export async function upsertProvider(
  actor: SessionUser,
  input: { id?: string; slug: string; name: string; kind: LiveProviderKind; allowedDomains: string[]; enabled: boolean },
): Promise<ProviderResult<{ id: string }>> {
  if (!hasPermission(actor as never, "platform:settings")) {
    return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  }
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(slug)) return { ok: false, code: "VALIDATION", message: "Slug must be 2-31 lowercase letters, numbers or dashes." };
  if (input.name.trim().length < 2 || input.name.trim().length > 40) return { ok: false, code: "VALIDATION", message: "Name must be 2-40 characters." };
  const domains = [...new Set(input.allowedDomains.map((domain) => domain.trim().toLowerCase()).filter(Boolean))]
    .filter((domain) => /^[a-z0-9.*-]+(\.[a-z0-9*-]+)+$/.test(domain));
  if (input.id) {
    const existing = await db.liveSessionProvider.findUnique({ where: { id: input.id }, select: { id: true } });
    if (!existing) return { ok: false, code: "NOT_FOUND", message: "Provider not found." };
    const clash = await db.liveSessionProvider.findUnique({ where: { slug }, select: { id: true } });
    if (clash && clash.id !== input.id) return { ok: false, code: "CONFLICT", message: "That slug is in use." };
    await db.liveSessionProvider.update({ where: { id: input.id }, data: { slug, name: input.name.trim(), kind: input.kind, allowedDomains: domains, enabled: input.enabled } });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "live.provider.update", targetType: "liveProvider", targetId: input.id, metadata: { slug } });
    return { ok: true, data: { id: input.id } };
  }
  const clash = await db.liveSessionProvider.findUnique({ where: { slug }, select: { id: true } });
  if (clash) return { ok: false, code: "CONFLICT", message: "That slug is in use." };
  const created = await db.liveSessionProvider.create({
    data: { slug, name: input.name.trim(), kind: input.kind, allowedDomains: domains, enabled: input.enabled },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "live.provider.create", targetType: "liveProvider", targetId: created.id, metadata: { slug, kind: input.kind } });
  return { ok: true, data: { id: created.id } };
}

/**
 * Future API-driver seam (documented, intentionally not simulated): when
 * LIVE_PROVIDER_ZOOM_* credentials exist, an adapter would create meetings
 * through the provider API. Without credentials this reports honestly.
 */
export async function createMeetingViaApiDriver(): Promise<ProviderResult<never>> {
  return { ok: false, code: "CONFLICT", message: "No API meeting provider is configured on this deployment (EXTERNAL_LINK mode only)." };
}
