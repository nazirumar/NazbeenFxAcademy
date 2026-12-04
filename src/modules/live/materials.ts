import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { deleteObject, getObject, objectStorageConfigured, putObject } from "@/lib/object-storage";
import {
  canAccessSessionContent,
  canManageSession,
  canViewSession,
  type AccessSession,
} from "@/modules/live/access";
import type { SessionUser } from "@/types/auth";
import type { LiveReplayAccess, LiveReplayStatus, LiveResourceKind } from "@prisma/client";

/**
 * Live session materials (Phase 11): resources (files/links) and replays.
 *
 * Storage uses Neon Object Storage when the branch credentials are present,
 * with a local-disk driver (LIVE_RESOURCE_DIR; dev default .data/live-resources)
 * as the fallback. Keys carry no user data (UUID + extension) and bytes are
 * served ONLY through the access-checked download route. Without a configured
 * driver, production reports an honest "storage not configured" state instead
 * of pretending.
 */

export const MAX_RESOURCE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_RESOURCE_TYPES: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "text/plain": ".txt",
};

export const RESOURCE_KINDS: LiveResourceKind[] = [
  "PDF",
  "SLIDES",
  "WORKSHEET",
  "IMAGE",
  "EXTERNAL_LINK",
  "OUTLINE",
  "ASSIGNMENT",
];

function localRoot(): string | null {
  const configured = process.env.LIVE_RESOURCE_DIR;
  if (configured && configured.length > 0) return configured;
  if (process.env.NODE_ENV !== "production") {
    return path.join(process.cwd(), ".data", "live-resources");
  }
  return null;
}

export function resourceStorageConfigured(): boolean {
  return objectStorageConfigured() || localRoot() !== null;
}

export function isConfiguredResourceMime(mime: string): boolean {
  return mime in ALLOWED_RESOURCE_TYPES;
}

/** Keys are `<uuid><ext>` — no user input, no traversal surface. */
export function buildResourceKey(mimeType: string): string {
  const ext = ALLOWED_RESOURCE_TYPES[mimeType] ?? ".bin";
  return `${randomUUID()}${ext}`;
}

function isValidResourceKey(key: string): boolean {
  return /^[0-9a-f-]{36}\.(pdf|png|jpg|webp|txt)$/.test(key);
}

function resolveKeyPath(key: string): string | null {
  const root = localRoot();
  if (!root) return null;
  if (!isValidResourceKey(key)) return null;
  const target = path.resolve(root, key);
  if (!target.startsWith(path.resolve(root))) return null;
  return target;
}

export async function putResourceBytes(
  key: string,
  bytes: Uint8Array,
  mimeType?: string,
): Promise<void> {
  if (!isValidResourceKey(key)) throw new Error("invalid_resource_key");
  if (objectStorageConfigured()) {
    await putObject(`live/${key}`, bytes, { contentType: mimeType });
    return;
  }
  const target = resolveKeyPath(key);
  if (!target) throw new Error("invalid_resource_key");
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

export async function getResourceBytes(key: string): Promise<Uint8Array | null> {
  if (!isValidResourceKey(key)) return null;
  if (objectStorageConfigured()) return getObject(`live/${key}`);
  const target = resolveKeyPath(key);
  if (!target) return null;
  try {
    return await readFile(target);
  } catch {
    return null;
  }
}

async function removeResourceBytes(key: string): Promise<void> {
  if (!isValidResourceKey(key)) return;
  if (objectStorageConfigured()) {
    await deleteObject(`live/${key}`);
    return;
  }
  const target = resolveKeyPath(key);
  if (!target) return;
  await unlink(target).catch(() => undefined);
}

export type MaterialResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "VALIDATION" | "CONFLICT"; message: string };

export interface AddResourceInput {
  sessionId: string;
  title: string;
  kind: LiveResourceKind;
  externalUrl?: string | null;
  mimeType?: string | null;
  bytes?: Uint8Array | null;
  originalName?: string | null;
  visibleFrom?: Date | null;
}

export async function addResource(
  actor: SessionUser,
  input: AddResourceInput,
): Promise<MaterialResult<{ id: string }>> {
  const session = await db.liveSession.findUnique({
    where: { id: input.sessionId },
    select: { id: true, createdById: true },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session)))
    return { ok: false, code: "FORBIDDEN", message: "Not your session." };
  if (input.title.trim().length < 2 || input.title.trim().length > 120) {
    return { ok: false, code: "VALIDATION", message: "Resource title must be 2-120 characters." };
  }

  let storageKey: string | null = null;
  let sizeBytes: number | null = null;
  const mimeType = input.mimeType ?? null;

  if (input.kind === "EXTERNAL_LINK") {
    if (!input.externalUrl || !/^https:\/\/[^\s]+$/.test(input.externalUrl)) {
      return { ok: false, code: "VALIDATION", message: "External links must use https." };
    }
  } else if (input.bytes) {
    if (!resourceStorageConfigured()) {
      return {
        ok: false,
        code: "CONFLICT",
        message:
          "File storage is not configured on this deployment — use an approved external link instead.",
      };
    }
    if (!mimeType || !isConfiguredResourceMime(mimeType)) {
      return {
        ok: false,
        code: "VALIDATION",
        message: `Allowed file types: ${Object.values(ALLOWED_RESOURCE_TYPES).join(", ")}.`,
      };
    }
    if (input.bytes.byteLength > MAX_RESOURCE_BYTES) {
      return { ok: false, code: "VALIDATION", message: "Files are limited to 10 MB." };
    }
    // Magic-byte sniffing for the declared type — never trust the client header.
    if (!matchesMagicBytes(mimeType, input.bytes)) {
      return {
        ok: false,
        code: "VALIDATION",
        message: "The file content does not match its declared type.",
      };
    }
    storageKey = buildResourceKey(mimeType);
    await putResourceBytes(storageKey, input.bytes, mimeType);
    sizeBytes = input.bytes.byteLength;
  } else {
    return { ok: false, code: "VALIDATION", message: "Provide a file or an https external link." };
  }

  const resource = await db.liveSessionResource.create({
    data: {
      sessionId: input.sessionId,
      title: input.title.trim(),
      kind: input.kind,
      storageKey,
      externalUrl: input.kind === "EXTERNAL_LINK" ? input.externalUrl! : null,
      mimeType,
      sizeBytes,
      visibleFrom: input.visibleFrom ?? null,
      uploadedById: actor.id,
    },
    select: { id: true },
  });
  await db.liveSessionAuditLog
    .create({
      data: {
        sessionId: input.sessionId,
        actorId: actor.id,
        actorEmail: actor.email,
        action: "resource.add",
        targetType: "resource",
        targetId: resource.id,
        metadata: { kind: input.kind, sizeBytes },
      },
    })
    .catch(() => undefined);
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "live.resource.add",
    targetType: "liveSession",
    targetId: input.sessionId,
    metadata: { kind: input.kind },
  });
  return { ok: true, data: { id: resource.id } };
}

/** Magic-byte signatures for the allowlisted types (defense against mislabeled uploads). */
export function matchesMagicBytes(mimeType: string, bytes: Uint8Array): boolean {
  const head = bytes.slice(0, 8);
  const startsWith = (sig: number[]) => sig.every((byte, index) => head[index] === byte);
  switch (mimeType) {
    case "application/pdf":
      return startsWith([0x25, 0x50, 0x44, 0x46]); // %PDF
    case "image/png":
      return startsWith([0x89, 0x50, 0x4e, 0x47]);
    case "image/jpeg":
      return startsWith([0xff, 0xd8, 0xff]);
    case "image/webp":
      return (
        bytes.length > 12 &&
        String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
        String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
      );
    case "text/plain":
      return true; // validated by the extension allowlist
    default:
      return false;
  }
}

export async function removeResource(
  actor: SessionUser,
  resourceId: string,
): Promise<MaterialResult<{ id: string }>> {
  const resource = await db.liveSessionResource.findUnique({
    where: { id: resourceId },
    select: { id: true, sessionId: true, storageKey: true },
  });
  if (!resource) return { ok: false, code: "NOT_FOUND", message: "Resource not found." };
  const session = await db.liveSession.findUnique({
    where: { id: resource.sessionId },
    select: { id: true, createdById: true },
  });
  if (!session || !(await canManageSession(actor, session)))
    return { ok: false, code: "FORBIDDEN", message: "Not your session." };
  await db.liveSessionResource.delete({ where: { id: resourceId } });
  if (resource.storageKey) await removeResourceBytes(resource.storageKey);
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "live.resource.remove",
    targetType: "liveSession",
    targetId: resource.sessionId,
    metadata: { resourceId },
  });
  return { ok: true, data: { id: resourceId } };
}

/** Access-checked bytes/URL resolution for the download route. */
export async function resolveResourceForViewer(
  user: SessionUser,
  resourceId: string,
): Promise<
  MaterialResult<{
    title: string;
    mimeType: string | null;
    externalUrl: string | null;
    bytes: Uint8Array | null;
    sizeBytes: number | null;
  }>
> {
  const resource = await db.liveSessionResource.findUnique({
    where: { id: resourceId },
    include: {
      session: {
        select: {
          id: true,
          status: true,
          visibility: true,
          startsAt: true,
          endsAt: true,
          joinWindowMinutes: true,
          courseId: true,
          createdById: true,
        },
      },
    },
  });
  if (!resource) return { ok: false, code: "NOT_FOUND", message: "Resource not found." };
  const view = await canViewSession(user, resource.session as AccessSession);
  if (!view.allowed)
    return { ok: false, code: "FORBIDDEN", message: "You do not have access to this session." };
  const content = await canAccessSessionContent(user, resource.session as AccessSession);
  if (!content.allowed)
    return { ok: false, code: "FORBIDDEN", message: "Resources are for registered participants." };
  if (resource.visibleFrom && resource.visibleFrom.getTime() > Date.now()) {
    return { ok: false, code: "CONFLICT", message: "This resource is not published yet." };
  }
  const bytes = resource.storageKey ? await getResourceBytes(resource.storageKey) : null;
  if (resource.storageKey && !bytes)
    return { ok: false, code: "NOT_FOUND", message: "File missing from storage." };
  return {
    ok: true,
    data: {
      title: resource.title,
      mimeType: resource.mimeType,
      externalUrl: resource.externalUrl,
      bytes,
      sizeBytes: resource.sizeBytes,
    },
  };
}

// --- Replays -------------------------------------------------------------------

export interface UpsertRecordingInput {
  sessionId: string;
  title: string;
  description?: string | null;
  provider?: string | null;
  url?: string | null;
  storageKey?: string | null;
  status: LiveReplayStatus;
  accessLevel: LiveReplayAccess;
}

export async function upsertRecording(
  actor: SessionUser,
  input: UpsertRecordingInput,
): Promise<MaterialResult<{ id: string }>> {
  const session = await db.liveSession.findUnique({
    where: { id: input.sessionId },
    select: { id: true, createdById: true },
  });
  if (!session) return { ok: false, code: "NOT_FOUND", message: "Session not found." };
  if (!(await canManageSession(actor, session)))
    return { ok: false, code: "FORBIDDEN", message: "Not your session." };
  if (input.title.trim().length < 2)
    return { ok: false, code: "VALIDATION", message: "Replay title required." };
  if (input.url && !/^https:\/\/[^\s]+$/.test(input.url)) {
    return { ok: false, code: "VALIDATION", message: "Recording URLs must use https." };
  }
  if (input.status === "AVAILABLE" && !input.url && !input.storageKey) {
    return {
      ok: false,
      code: "VALIDATION",
      message: "An available replay needs a recording URL or an uploaded file.",
    };
  }
  const data = {
    title: input.title.trim(),
    description: input.description?.trim() || null,
    provider: input.provider?.trim() || null,
    url: input.url?.trim() || null,
    storageKey: input.storageKey ?? null,
    status: input.status,
    accessLevel: input.accessLevel,
    publishedAt: input.status === "AVAILABLE" ? new Date() : null,
    publishedById: actor.id,
  };
  const recording = await db.liveSessionRecording.upsert({
    where: { sessionId: input.sessionId },
    create: { sessionId: input.sessionId, ...data },
    update: data,
    select: { id: true },
  });
  await db.liveSessionAuditLog
    .create({
      data: {
        sessionId: input.sessionId,
        actorId: actor.id,
        actorEmail: actor.email,
        action: `replay.${input.status.toLowerCase()}`,
        targetType: "recording",
        targetId: recording.id,
      },
    })
    .catch(() => undefined);

  if (input.status === "AVAILABLE") {
    const { notifyRegistrationEvent } = await import("@/modules/live/reminders");
    const full = await db.liveSession.findUnique({
      where: { id: input.sessionId },
      select: { slug: true, startsAt: true, timezone: true, title: true },
    });
    const recipients = await db.liveSessionRegistration.findMany({
      where: { sessionId: input.sessionId, status: { in: ["REGISTERED", "ATTENDED", "ABSENT"] } },
      select: { userId: true },
      take: 1000,
    });
    for (const recipient of recipients) {
      await notifyRegistrationEvent({
        kind: "REPLAY_PUBLISHED",
        sessionId: input.sessionId,
        sessionSlug: full?.slug ?? "",
        userId: recipient.userId,
        startsAt: full?.startsAt ?? new Date(),
        timezone: full?.timezone ?? "UTC",
        title: full?.title ?? input.title,
      });
      await db.liveSessionReminder
        .upsert({
          where: {
            sessionId_userId_kind: {
              sessionId: input.sessionId,
              userId: recipient.userId,
              kind: "SESSION_REPLAY",
            },
          },
          create: {
            sessionId: input.sessionId,
            userId: recipient.userId,
            kind: "SESSION_REPLAY",
            scheduledFor: new Date(),
            status: "SENT",
            sentAt: new Date(),
          },
          update: { status: "SENT", sentAt: new Date() },
        })
        .catch(() => undefined);
    }
  }
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: `live.replay.${input.status.toLowerCase()}`,
    targetType: "liveSession",
    targetId: input.sessionId,
  });
  return { ok: true, data: { id: recording.id } };
}

/**
 * Replay access resolution — server-side only. SESSION_ACCESS requires
 * participation; COURSE_ONLY requires course access; MEMBERS any member;
 * PUBLIC any authenticated user. REMOVED/PROCESSING never resolve.
 */
export async function resolveReplayForViewer(
  user: SessionUser,
  sessionId: string,
): Promise<
  MaterialResult<{
    recordingId: string;
    title: string;
    description: string | null;
    url: string | null;
    storageKey: string | null;
    status: LiveReplayStatus;
    accessLevel: LiveReplayAccess;
  }>
> {
  const recording = await db.liveSessionRecording.findUnique({
    where: { sessionId },
    include: {
      session: {
        select: {
          id: true,
          status: true,
          visibility: true,
          startsAt: true,
          endsAt: true,
          joinWindowMinutes: true,
          courseId: true,
          createdById: true,
        },
      },
    },
  });
  if (!recording)
    return { ok: false, code: "NOT_FOUND", message: "No replay for this session yet." };
  if (recording.status === "REMOVED")
    return { ok: false, code: "NOT_FOUND", message: "This replay is not available." };
  if (recording.status !== "AVAILABLE") {
    return {
      ok: false,
      code: "CONFLICT",
      message:
        recording.status === "PROCESSING"
          ? "The replay is still processing."
          : "The replay is not published yet.",
    };
  }
  const staff = await canManageSession(user, recording.session);
  if (staff) {
    return {
      ok: true,
      data: {
        recordingId: recording.id,
        title: recording.title,
        description: recording.description,
        url: recording.url,
        storageKey: recording.storageKey,
        status: recording.status,
        accessLevel: recording.accessLevel,
      },
    };
  }
  const view = await canViewSession(user, recording.session as AccessSession);
  if (!view.allowed)
    return { ok: false, code: "FORBIDDEN", message: "You do not have access to this session." };

  if (recording.accessLevel === "SESSION_ACCESS") {
    const content = await canAccessSessionContent(user, recording.session as AccessSession);
    if (!content.allowed)
      return { ok: false, code: "FORBIDDEN", message: "Replays are for registered participants." };
  } else if (recording.accessLevel === "COURSE_ONLY") {
    if (!recording.session.courseId)
      return { ok: false, code: "NOT_FOUND", message: "Replay misconfigured." };
    const { resolveCourseAccess } = await import("@/modules/courses/access");
    if (!(await resolveCourseAccess(user, recording.session.courseId)).allowed) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "This replay is limited to course students.",
      };
    }
  } else if (recording.accessLevel === "MEMBERS") {
    // any authenticated member — pass
  }
  return {
    ok: true,
    data: {
      recordingId: recording.id,
      title: recording.title,
      description: recording.description,
      url: recording.url,
      storageKey: recording.storageKey,
      status: recording.status,
      accessLevel: recording.accessLevel,
    },
  };
}

/** Public replay library rows the viewer may open (statuses + access resolved). */
export async function listReplaysForViewer(user: SessionUser, page = 1, pageSize = 12) {
  const recordings = await db.liveSessionRecording.findMany({
    where: { status: "AVAILABLE" },
    include: {
      session: {
        select: {
          slug: true,
          title: true,
          type: true,
          startsAt: true,
          timezone: true,
          status: true,
          visibility: true,
          courseId: true,
          createdById: true,
          joinWindowMinutes: true,
          endsAt: true,
        },
      },
    },
    orderBy: { publishedAt: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  // Resolve access honestly per row (small pages keep this cheap).
  const rows = await Promise.all(
    recordings.map(async (recording) => {
      const outcome = await resolveReplayForViewer(user, recording.sessionId).catch(() => null);
      return {
        sessionId: recording.sessionId,
        slug: recording.session.slug,
        title: recording.title,
        sessionTitle: recording.session.title,
        sessionType: recording.session.type,
        startsAt: recording.session.startsAt,
        timezone: recording.session.timezone,
        publishedAt: recording.publishedAt,
        accessLevel: recording.accessLevel,
        canWatch: outcome?.ok === true,
        locked: !(outcome?.ok === true),
      };
    }),
  );
  const total = await db.liveSessionRecording.count({ where: { status: "AVAILABLE" } });
  return {
    rows: rows.filter((row) => row.canWatch || row.locked),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// Storage hash helper kept for future signed URLs (unused today).
export function storageKeyFingerprint(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 16);
}
