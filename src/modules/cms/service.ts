import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { ZodError } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { getStorageDriver } from "@/lib/storage";
import { hasPermission } from "@/modules/auth/roles";
import { getSettingValue } from "@/modules/admin/platform";
import { buildFaqCmsInput, FAQ_CMS_KEY } from "@/modules/cms/faq-parity";
import {
  ABOUT_CMS_KEY,
  CONTACT_CMS_KEY,
  RESOURCES_CMS_KEY,
  buildAboutCmsInput,
  buildContactCmsInput,
  buildResourcesCmsInput,
} from "@/modules/cms/marketing-parity";
import { HOME_CMS_KEY, buildHomeCmsInput } from "@/modules/cms/home-parity";
import {
  cmsPageKeySchema,
  cmsPageSchema,
  mediaAssetSchema,
  parseCmsBlocks,
  parseSeoMeta,
  type CmsBlock,
  type CmsPageInput,
  type SeoMeta,
} from "@/modules/cms/schemas";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 16 (CMS) — DB-backed pages, publish workflow and media registry.
 *
 * Read access requires `platform:settings`; every write requires
 * `settings:manage` (SUPER_ADMIN) and is audited. Content is accepted only as
 * the typed block/SEO shapes from `cms/schemas.ts` — never raw HTML/CSS/JS.
 * Stored JSON is re-validated on every read so corrupt rows cannot reach the UI.
 *
 * This module is a prepared service layer: it is intentionally not yet exposed
 * through routes or admin pages, and its tables are created only when the
 * additive migration is deliberately deployed.
 */

const log = logger.child("cms:service");

export type CmsResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export type CmsStatus = "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED";

export interface CmsPageSummary {
  key: string;
  title: string;
  status: CmsStatus;
  blockCount: number;
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface CmsPageDetail {
  key: string;
  title: string;
  status: CmsStatus;
  seo: SeoMeta;
  blocks: CmsBlock[];
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface CmsRevisionSummary {
  id: string;
  status: CmsStatus;
  note: string | null;
  createdAt: Date;
  actorEmail: string | null;
}

export interface MediaAssetSummary {
  id: string;
  storageKey: string;
  provider: "LOCAL" | "OBJECT_STORAGE";
  mimeType: string;
  byteSize: number;
  width: number | null;
  height: number | null;
  altText: string;
  caption: string | null;
  createdAt: Date;
}

export interface MediaReference {
  pageKey: string;
  title: string;
  status: CmsStatus;
  location: string;
}

export interface PublicMediaAsset {
  id: string;
  storageKey: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  altText: string;
}

const PUBLIC_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

const ASSET_REF_FIELDS = new Set(["imageAssetId", "mobileImageAssetId"]);

function collectAssetRefs(value: unknown, path: string, out: { id: string; location: string }[]): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectAssetRefs(item, `${path}[${index}]`, out));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const next = path ? `${path}.${key}` : key;
    if (ASSET_REF_FIELDS.has(key) && typeof child === "string" && child.trim()) {
      out.push({ id: child.trim(), location: next });
    }
    collectAssetRefs(child, next, out);
  }
}

const FORBIDDEN: CmsResult<never> = {
  ok: false,
  code: "FORBIDDEN",
  message: "CMS management requires settings:manage (SUPER_ADMIN).",
};

function deny(code: "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "FORBIDDEN", message: string): CmsResult<never> {
  return { ok: false, code, message };
}

function validationMessage(error: ZodError): string {
  return error.issues[0]?.message ?? "Invalid CMS content.";
}

/**
 * Runtime gate. All CMS routes/pages call this before touching CMS tables so a
 * deployment that has not applied the additive migration stays functional and
 * shows a truthful "not configured" state instead of failing a query.
 */
export async function isCmsEnabled(): Promise<boolean> {
  try {
    return (await getSettingValue("platform.cms_enabled")) === "true";
  } catch {
    return false;
  }
}

function canRead(actor: SessionUser): boolean {
  return hasPermission(actor, "platform:settings");
}

function canWrite(actor: SessionUser): boolean {
  return hasPermission(actor, "settings:manage");
}

type StoredContent = Pick<CmsPageInput, "title" | "status"> & { seo: SeoMeta; blocks: CmsBlock[] };

async function writeRevision(
  pageId: string,
  content: StoredContent,
  actor: SessionUser,
  note: string,
): Promise<void> {
  await db.cmsPageRevision.create({
    data: {
      pageId,
      title: content.title,
      seo: content.seo as unknown as Prisma.InputJsonValue,
      blocks: content.blocks as unknown as Prisma.InputJsonValue,
      status: content.status,
      note,
      createdById: actor.id,
    },
    select: { id: true },
  });
}

function toDetail(row: {
  id?: string;
  key: string;
  title: string;
  status: string;
  seo: unknown;
  blocks: unknown;
  publishedAt: Date | null;
  updatedAt: Date;
}): CmsPageDetail | null {
  const seo = parseSeoMeta(row.seo);
  const blocks = parseCmsBlocks(row.blocks);
  if (!seo || !blocks) return null;
  return {
    key: row.key,
    title: row.title,
    status: row.status as CmsStatus,
    seo,
    blocks,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

// --- Pages (admin) ----------------------------------------------------------------

export async function listCmsPageRevisions(
  actor: SessionUser,
  key: string,
): Promise<CmsResult<CmsRevisionSummary[]>> {
  if (!canRead(actor)) return deny("FORBIDDEN", "Settings access required.");
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  const page = await db.cmsPage.findUnique({ where: { key: parsedKey.data }, select: { id: true } });
  if (!page) return deny("NOT_FOUND", "CMS page not found.");
  const rows = await db.cmsPageRevision.findMany({
    where: { pageId: page.id },
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      createdBy: { select: { email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return {
    ok: true,
    data: rows.map((row) => ({
      id: row.id,
      status: row.status as CmsStatus,
      note: row.note,
      createdAt: row.createdAt,
      actorEmail: row.createdBy?.email ?? null,
    })),
  };
}

export async function restoreCmsPageRevision(
  actor: SessionUser,
  key: string,
  revisionId: string,
): Promise<CmsResult<{ key: string; status: CmsStatus }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  if (!revisionId || revisionId.length > 64) return deny("VALIDATION", "Invalid revision id.");
  const page = await db.cmsPage.findUnique({
    where: { key: parsedKey.data },
    select: { id: true, key: true, status: true },
  });
  if (!page) return deny("NOT_FOUND", "CMS page not found.");
  if (page.status === "ARCHIVED") return deny("CONFLICT", "Archived pages cannot be restored.");

  const revision = await db.cmsPageRevision.findFirst({
    where: { id: revisionId, pageId: page.id },
    select: { title: true, seo: true, blocks: true },
  });
  if (!revision) return deny("NOT_FOUND", "Revision not found.");
  const seo = parseSeoMeta(revision.seo);
  const blocks = parseCmsBlocks(revision.blocks);
  if (!seo || !blocks) return deny("CONFLICT", "Stored revision content is invalid.");

  await db.cmsPage.update({
    where: { id: page.id },
    data: {
      title: revision.title,
      seo: seo as unknown as Prisma.InputJsonValue,
      blocks: blocks as unknown as Prisma.InputJsonValue,
      status: "DRAFT",
      publishedAt: null,
      publishedById: null,
      updatedById: actor.id,
    },
    select: { id: true },
  });
  await writeRevision(page.id, { title: revision.title, status: "DRAFT", seo, blocks }, actor, `Restored revision ${revisionId}`);
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.page_revision_restored",
    targetType: "cmsPage",
    targetId: page.key,
    metadata: { revisionId },
  });
  return { ok: true, data: { key: page.key, status: "DRAFT" } };
}

export async function listCmsPages(actor: SessionUser): Promise<CmsResult<CmsPageSummary[]>> {
  if (!canRead(actor)) return deny("FORBIDDEN", "Settings access required.");
  const rows = await db.cmsPage.findMany({
    select: {
      key: true,
      title: true,
      status: true,
      blocks: true,
      publishedAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return {
    ok: true,
    data: rows.map((row) => {
      const blocks = parseCmsBlocks(row.blocks) ?? [];
      return {
        key: row.key,
        title: row.title,
        status: row.status as CmsStatus,
        blockCount: blocks.length,
        publishedAt: row.publishedAt,
        updatedAt: row.updatedAt,
      };
    }),
  };
}

export async function getCmsPage(
  actor: SessionUser,
  key: string,
): Promise<CmsResult<CmsPageDetail>> {
  if (!canRead(actor)) return deny("FORBIDDEN", "Settings access required.");
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  const row = await db.cmsPage.findUnique({
    where: { key: parsedKey.data },
    select: { key: true, title: true, status: true, seo: true, blocks: true, publishedAt: true, updatedAt: true },
  });
  if (!row) return deny("NOT_FOUND", "CMS page not found.");
  const detail = toDetail(row);
  if (!detail) return deny("CONFLICT", "Stored page content is invalid and was not rendered.");
  return { ok: true, data: detail };
}

/** New pages always start as DRAFT; publishing is a separate, audited action. */
export async function createCmsPage(
  actor: SessionUser,
  input: Omit<CmsPageInput, "status">,
): Promise<CmsResult<{ key: string }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  const parsed = cmsPageSchema.safeParse({ ...input, status: "DRAFT" });
  if (!parsed.success) return deny("VALIDATION", validationMessage(parsed.error));
  const content = { ...parsed.data, status: "DRAFT" as const };

  const existing = await db.cmsPage.findUnique({ where: { key: content.key }, select: { id: true } });
  if (existing) return deny("CONFLICT", "A page with that key already exists.");

  const created = await db.cmsPage.create({
    data: {
      key: content.key,
      title: content.title,
      status: "DRAFT",
      seo: content.seo as unknown as Prisma.InputJsonValue,
      blocks: content.blocks as unknown as Prisma.InputJsonValue,
      createdById: actor.id,
      updatedById: actor.id,
    },
    select: { id: true },
  });
  await writeRevision(
    created.id,
    { title: content.title, status: "DRAFT", seo: content.seo, blocks: content.blocks },
    actor,
    "Created draft",
  );
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.page_created",
    targetType: "cmsPage",
    targetId: content.key,
    metadata: { status: "DRAFT", blocks: content.blocks.length },
  });
  return { ok: true, data: { key: content.key } };
}

async function importStaticPage(
  actor: SessionUser,
  key: string,
  source: string,
  build: () => CmsPageInput,
): Promise<CmsResult<{ key: string }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  if (!(await isCmsEnabled())) return deny("CONFLICT", "CMS is not enabled on this deployment.");
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  const existing = await db.cmsPage.findUnique({ where: { key: parsedKey.data }, select: { id: true } });
  if (existing) return deny("CONFLICT", `A CMS page with key '${parsedKey.data}' already exists - import is one-time only.`);

  const input = build();
  const created = await createCmsPage(actor, {
    key: input.key,
    title: input.title,
    seo: input.seo,
    blocks: input.blocks,
  });
  if (!created.ok) return created;
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.page_imported",
    targetType: "cmsPage",
    targetId: created.data.key,
    metadata: { source, blocks: input.blocks.length },
  });
  return created;
}

/** One-time, parity-only import of the reviewed static FAQ content as a DRAFT. */
export async function importStaticFaqPage(actor: SessionUser): Promise<CmsResult<{ key: string }>> {
  return importStaticPage(actor, FAQ_CMS_KEY, "config/faq-data", buildFaqCmsInput);
}

export async function importStaticAboutPage(actor: SessionUser): Promise<CmsResult<{ key: string }>> {
  return importStaticPage(actor, ABOUT_CMS_KEY, "config/marketing-content+site", buildAboutCmsInput);
}

export async function importStaticContactPage(actor: SessionUser): Promise<CmsResult<{ key: string }>> {
  return importStaticPage(actor, CONTACT_CMS_KEY, "marketing/contact-page", buildContactCmsInput);
}

export async function importStaticResourcesPage(actor: SessionUser): Promise<CmsResult<{ key: string }>> {
  return importStaticPage(actor, RESOURCES_CMS_KEY, "marketing/resources-page", buildResourcesCmsInput);
}

export async function importStaticHomePage(actor: SessionUser): Promise<CmsResult<{ key: string }>> {
  return importStaticPage(actor, HOME_CMS_KEY, "marketing/home-page", buildHomeCmsInput);
}

/** Editing a published page returns it to DRAFT so changes cannot bypass review. */
export async function saveCmsPage(
  actor: SessionUser,
  key: string,
  input: Omit<CmsPageInput, "status">,
): Promise<CmsResult<{ key: string; status: CmsStatus }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  const parsed = cmsPageSchema.safeParse({ ...input, status: "DRAFT" });
  if (!parsed.success) return deny("VALIDATION", validationMessage(parsed.error));
  const content = { ...parsed.data, status: "DRAFT" as const };

  const current = await db.cmsPage.findUnique({
    where: { key: parsedKey.data },
    select: { id: true, status: true },
  });
  if (!current) return deny("NOT_FOUND", "CMS page not found.");
  if (current.status === "ARCHIVED") return deny("CONFLICT", "Archived pages cannot be edited.");

  await db.cmsPage.update({
    where: { id: current.id },
    data: {
      title: content.title,
      seo: content.seo as unknown as Prisma.InputJsonValue,
      blocks: content.blocks as unknown as Prisma.InputJsonValue,
      status: "DRAFT",
      publishedAt: null,
      publishedById: null,
      updatedById: actor.id,
    },
    select: { id: true },
  });
  await writeRevision(
    current.id,
    { title: content.title, status: "DRAFT", seo: content.seo, blocks: content.blocks },
    actor,
    "Saved draft",
  );
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.page_updated",
    targetType: "cmsPage",
    targetId: content.key,
    metadata: { status: "DRAFT", blocks: content.blocks.length },
  });
  return { ok: true, data: { key: content.key, status: "DRAFT" } };
}

export async function submitCmsPageForReview(
  actor: SessionUser,
  key: string,
): Promise<CmsResult<{ key: string; status: CmsStatus }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  const row = await db.cmsPage.findUnique({
    where: { key: parsedKey.data },
    select: { id: true, key: true, title: true, seo: true, blocks: true, status: true },
  });
  if (!row) return deny("NOT_FOUND", "CMS page not found.");
  if (row.status !== "DRAFT") return deny("CONFLICT", "Only draft pages can be submitted for review.");
  const detail = toDetail({ ...row, publishedAt: null, updatedAt: new Date(0) });
  if (!detail) return deny("CONFLICT", "Stored page content is invalid.");

  await db.cmsPage.update({
    where: { id: row.id },
    data: { status: "IN_REVIEW", updatedById: actor.id },
    select: { id: true },
  });
  await writeRevision(
    row.id,
    { title: detail.title, status: "IN_REVIEW", seo: detail.seo, blocks: detail.blocks },
    actor,
    "Submitted for review",
  );
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.page_submitted",
    targetType: "cmsPage",
    targetId: detail.key,
  });
  return { ok: true, data: { key: detail.key, status: "IN_REVIEW" } };
}

export async function publishCmsPage(
  actor: SessionUser,
  key: string,
): Promise<CmsResult<{ key: string; publishedAt: Date }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  const row = await db.cmsPage.findUnique({
    where: { key: parsedKey.data },
    select: { id: true, key: true, title: true, seo: true, blocks: true, status: true },
  });
  if (!row) return deny("NOT_FOUND", "CMS page not found.");
  if (row.status === "ARCHIVED") return deny("CONFLICT", "Archived pages cannot be published.");
  const detail = toDetail({ ...row, publishedAt: null, updatedAt: new Date(0) });
  if (!detail) return deny("CONFLICT", "Stored page content is invalid and was not published.");

  const publishedAt = new Date();
  await db.cmsPage.update({
    where: { id: row.id },
    data: {
      status: "PUBLISHED",
      publishedAt,
      publishedById: actor.id,
      updatedById: actor.id,
    },
    select: { id: true },
  });
  await writeRevision(
    row.id,
    { title: detail.title, status: "PUBLISHED", seo: detail.seo, blocks: detail.blocks },
    actor,
    "Published",
  );
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.page_published",
    targetType: "cmsPage",
    targetId: detail.key,
    metadata: { blocks: detail.blocks.length, title: detail.title },
  });
  return { ok: true, data: { key: detail.key, publishedAt } };
}

export async function archiveCmsPage(
  actor: SessionUser,
  key: string,
): Promise<CmsResult<{ key: string }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return deny("VALIDATION", "Invalid page key.");
  const row = await db.cmsPage.findUnique({
    where: { key: parsedKey.data },
    select: { id: true, key: true, title: true, seo: true, blocks: true, status: true },
  });
  if (!row) return deny("NOT_FOUND", "CMS page not found.");
  const detail = toDetail({ ...row, publishedAt: null, updatedAt: new Date(0) });
  if (!detail) return deny("CONFLICT", "Stored page content is invalid.");

  await db.cmsPage.update({
    where: { id: row.id },
    data: { status: "ARCHIVED", publishedAt: null, publishedById: null, updatedById: actor.id },
    select: { id: true },
  });
  await writeRevision(
    row.id,
    { title: detail.title, status: "ARCHIVED", seo: detail.seo, blocks: detail.blocks },
    actor,
    "Archived",
  );
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.page_archived",
    targetType: "cmsPage",
    targetId: detail.key,
  });
  return { ok: true, data: { key: detail.key } };
}

// --- Public reads (no session required) --------------------------------------------

/** Only validated, PUBLISHED content is ever returned to the public. */
export async function getPublishedCmsPage(key: string): Promise<CmsPageDetail | null> {
  const parsedKey = cmsPageKeySchema.safeParse(key);
  if (!parsedKey.success) return null;
  const row = await db.cmsPage.findUnique({
    where: { key: parsedKey.data },
    select: { key: true, title: true, status: true, seo: true, blocks: true, publishedAt: true, updatedAt: true },
  });
  if (!row || row.status !== "PUBLISHED") return null;
  return toDetail(row);
}

/** Feed for a future DB-backed sitemap; drafts/revisions never leak here. */
export async function listPublishedCmsPages(): Promise<Pick<CmsPageSummary, "key" | "title" | "updatedAt">[]> {
  const rows = await db.cmsPage.findMany({
    where: { status: "PUBLISHED" },
    select: { key: true, title: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return rows;
}

// --- Media library ------------------------------------------------------------------

export async function listMediaAssets(actor: SessionUser): Promise<CmsResult<MediaAssetSummary[]>> {
  if (!canRead(actor)) return deny("FORBIDDEN", "Settings access required.");
  const rows = await db.mediaAsset.findMany({
    select: {
      id: true,
      storageKey: true,
      provider: true,
      mimeType: true,
      byteSize: true,
      width: true,
      height: true,
      altText: true,
      caption: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return { ok: true, data: rows };
}

export async function listMediaAssetReferenceCounts(
  actor: SessionUser,
): Promise<CmsResult<Record<string, number>>> {
  if (!canRead(actor)) return deny("FORBIDDEN", "Settings access required.");
  const pages = await db.cmsPage.findMany({
    select: { blocks: true },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });
  const counts: Record<string, number> = {};
  for (const page of pages) {
    const refs: { id: string; location: string }[] = [];
    collectAssetRefs(page.blocks, "blocks", refs);
    for (const ref of refs) counts[ref.id] = (counts[ref.id] ?? 0) + 1;
  }
  return { ok: true, data: counts };
}

export async function findMediaAssetReferences(
  actor: SessionUser,
  id: string,
): Promise<CmsResult<MediaReference[]>> {
  if (!canRead(actor)) return deny("FORBIDDEN", "Settings access required.");
  if (!id || id.length > 64) return deny("VALIDATION", "Invalid media asset id.");
  const pages = await db.cmsPage.findMany({
    select: { key: true, title: true, status: true, blocks: true },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });
  const refs: MediaReference[] = [];
  for (const page of pages) {
    const found: { id: string; location: string }[] = [];
    collectAssetRefs(page.blocks, "blocks", found);
    for (const ref of found) {
      if (ref.id === id) refs.push({ pageKey: page.key, title: page.title, status: page.status as CmsStatus, location: ref.location });
    }
  }
  return { ok: true, data: refs };
}

/**
 * Public read of a registered image. The id is an opaque registry key — no user
 * input ever becomes a storage path. Scriptable/undeclared formats are refused.
 */
export async function getPublicMediaAsset(id: string): Promise<PublicMediaAsset | null> {
  if (!id || id.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  const row = await db.mediaAsset.findUnique({
    where: { id },
    select: { id: true, storageKey: true, mimeType: true, width: true, height: true, altText: true },
  });
  if (!row || !PUBLIC_IMAGE_TYPES.has(row.mimeType)) return null;
  return row;
}

/** Batch lookup for renderer blocks; missing/deleted assets are simply omitted. */
export async function getPublicMediaAssets(ids: string[]): Promise<Map<string, PublicMediaAsset>> {
  const unique = [...new Set(ids.filter((id) => id.length > 0 && id.length <= 64))];
  if (unique.length === 0) return new Map();
  const rows = await db.mediaAsset.findMany({
    where: { id: { in: unique } },
    select: { id: true, storageKey: true, mimeType: true, width: true, height: true, altText: true },
  });
  return new Map(
    rows.filter((row) => PUBLIC_IMAGE_TYPES.has(row.mimeType)).map((row) => [row.id, row]),
  );
}

/** Called after bytes are stored through the existing private storage adapter. */
export async function registerMediaAsset(
  actor: SessionUser,
  input: unknown,
): Promise<CmsResult<{ id: string }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  const parsed = mediaAssetSchema.safeParse(input);
  if (!parsed.success) return deny("VALIDATION", validationMessage(parsed.error));
  const existing = await db.mediaAsset.findUnique({
    where: { storageKey: parsed.data.storageKey },
    select: { id: true },
  });
  if (existing) return deny("CONFLICT", "That storage key is already registered.");

  const created = await db.mediaAsset.create({
    data: { ...parsed.data, uploadedById: actor.id },
    select: { id: true },
  });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.media_registered",
    targetType: "mediaAsset",
    targetId: created.id,
    metadata: {
      provider: parsed.data.provider,
      mimeType: parsed.data.mimeType,
      byteSize: parsed.data.byteSize,
    },
  });
  return { ok: true, data: { id: created.id } };
}

/** Removes the registry row and best-effort removes the stored bytes. */
export async function removeMediaAsset(
  actor: SessionUser,
  id: string,
  options?: { force?: boolean },
): Promise<CmsResult<{ id: string }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  if (!id || id.length > 64) return deny("VALIDATION", "Invalid media asset id.");
  const row = await db.mediaAsset.findUnique({
    where: { id },
    select: { id: true, storageKey: true },
  });
  if (!row) return deny("NOT_FOUND", "Media asset not found.");

  const refs = await findMediaAssetReferences(actor, id);
  if (refs.ok && refs.data.length > 0 && !options?.force) {
    return deny(
      "CONFLICT",
      `Media asset is referenced by ${refs.data.length} CMS field(s) (${refs.data
        .slice(0, 3)
        .map((r) => r.pageKey)
        .join(", ")}). Replace references before deleting, or confirm forced removal.`,
    );
  }

  await db.mediaAsset.delete({ where: { id }, select: { id: true } });
  try {
    await getStorageDriver().remove(row.storageKey);
  } catch (error) {
    log.warn("media byte removal failed after registry delete", { id, error: String(error) });
  }
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.media_removed",
    targetType: "mediaAsset",
    targetId: row.id,
    metadata: { forced: Boolean(options?.force), references: refs.ok ? refs.data.length : null },
  });
  return { ok: true, data: { id: row.id } };
}

export async function updateMediaAsset(
  actor: SessionUser,
  id: string,
  input: { altText?: string; caption?: string | null },
): Promise<CmsResult<{ id: string }>> {
  if (!canWrite(actor)) return FORBIDDEN;
  if (!id || id.length > 64) return deny("VALIDATION", "Invalid media asset id.");
  const parsed = z
    .object({
      altText: z.string().trim().min(1).max(200).optional(),
      caption: z.string().trim().max(500).nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return deny("VALIDATION", validationMessage(parsed.error));
  const row = await db.mediaAsset.findUnique({ where: { id }, select: { id: true } });
  if (!row) return deny("NOT_FOUND", "Media asset not found.");
  await db.mediaAsset.update({
    where: { id },
    data: {
      ...(parsed.data.altText !== undefined ? { altText: parsed.data.altText } : {}),
      ...(parsed.data.caption !== undefined ? { caption: parsed.data.caption } : {}),
    },
    select: { id: true },
  });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "cms.media_updated",
    targetType: "mediaAsset",
    targetId: id,
    metadata: { fields: Object.keys(parsed.data) },
  });
  return { ok: true, data: { id } };
}
