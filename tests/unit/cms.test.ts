import { beforeEach, describe, expect, it, vi } from "vitest";
import { cmsPageSchema, mediaAssetSchema, parseCmsBlocks } from "@/modules/cms/schemas";
import type { CmsPageInput } from "@/modules/cms/schemas";
import type { SessionUser } from "@/types/auth";

const mocks = vi.hoisted(() => ({
  pageFindUnique: vi.fn(),
  pageFindMany: vi.fn(),
  pageCreate: vi.fn(),
  pageUpdate: vi.fn(),
  revisionCreate: vi.fn(),
  revisionFindMany: vi.fn(),
  mediaFindUnique: vi.fn(),
  mediaFindMany: vi.fn(),
  mediaCreate: vi.fn(),
  mediaDelete: vi.fn(),
  writeAudit: vi.fn(),
  storageRemove: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    cmsPage: {
      findUnique: mocks.pageFindUnique,
      findMany: mocks.pageFindMany,
      create: mocks.pageCreate,
      update: mocks.pageUpdate,
    },
    cmsPageRevision: { create: mocks.revisionCreate, findMany: mocks.revisionFindMany },
    mediaAsset: {
      findUnique: mocks.mediaFindUnique,
      findMany: mocks.mediaFindMany,
      create: mocks.mediaCreate,
      delete: mocks.mediaDelete,
    },
  },
}));

vi.mock("@/lib/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("@/lib/storage", () => ({ getStorageDriver: () => ({ remove: mocks.storageRemove }) }));
vi.mock("@/modules/admin/platform", () => ({ getSettingValue: vi.fn().mockResolvedValue("true") }));

const {
  createCmsPage,
  getPublicMediaAsset,
  getPublishedCmsPage,
  importStaticFaqPage,
  listCmsPageRevisions,
  publishCmsPage,
  registerMediaAsset,
  submitCmsPageForReview,
} = await import("@/modules/cms/service");

const superAdmin: SessionUser = {
  id: "user_super",
  name: "Owner",
  email: "owner@academy.example",
  image: null,
  role: "SUPER_ADMIN",
  status: "ACTIVE",
  emailVerified: null,
  createdAt: new Date(0),
};
const admin: SessionUser = { ...superAdmin, id: "user_admin", role: "ADMIN" };

const blocks: CmsPageInput["blocks"] = [
  { type: "HERO", heading: "Learn the market", description: "Structured Forex education for disciplined practice." },
];
const seo = { title: "Practice page", description: "A factual description of this page for search engines.", noIndex: false };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pageFindUnique.mockResolvedValue(null);
  mocks.pageFindMany.mockResolvedValue([]);
  mocks.pageCreate.mockResolvedValue({ id: "page_1" });
  mocks.pageUpdate.mockResolvedValue({ id: "page_1" });
  mocks.revisionCreate.mockResolvedValue({ id: "rev_1" });
  mocks.revisionFindMany.mockResolvedValue([]);
  mocks.mediaFindUnique.mockResolvedValue(null);
  mocks.mediaCreate.mockResolvedValue({ id: "media_1" });
  mocks.mediaDelete.mockResolvedValue({ id: "media_1" });
  mocks.writeAudit.mockResolvedValue({ id: "audit_1" });
  mocks.storageRemove.mockResolvedValue(undefined);
});

describe("CMS schema foundation", () => {
  it("accepts typed blocks and rejects unknown block types or unsafe links", () => {
    expect(parseCmsBlocks(blocks)).toHaveLength(1);
    expect(parseCmsBlocks([{ type: "SCRIPT", code: "alert(1)" }])).toBeNull();
    expect(
      parseCmsBlocks([
        { type: "LINK_LIST", links: [{ label: "External", href: "javascript:alert(1)" }] },
      ]),
    ).toBeNull();
  });

  it("validates page keys and media content without accepting arbitrary files", () => {
    const page = cmsPageSchema.safeParse({ key: "practice-plan", title: "Practice plan", status: "DRAFT", seo, blocks });
    expect(page.success).toBe(true);
    expect(cmsPageSchema.safeParse({ key: "Bad Key!", title: "Practice", status: "DRAFT", blocks }).success).toBe(false);
    expect(mediaAssetSchema.safeParse({ storageKey: "2026/x.png", provider: "LOCAL", mimeType: "image/png", byteSize: 10, sha256: "bad", altText: "Chart" }).success).toBe(false);
  });
});

describe("CMS service authorization and publish workflow", () => {
  it("refuses writes from ADMIN while allowing reads", async () => {
    expect((await createCmsPage(admin, { key: "practice", title: "Practice", seo, blocks })).ok).toBe(false);
    expect((await submitCmsPageForReview(admin, "practice")).ok).toBe(false);
  });

  it("always creates a draft and records a revision plus audit entry", async () => {
    const result = await createCmsPage(superAdmin, { key: "practice", title: "Practice", seo, blocks });
    expect(result).toEqual({ ok: true, data: { key: "practice" } });
    expect(mocks.pageCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "DRAFT" }) }),
    );
    expect(mocks.revisionCreate).toHaveBeenCalledOnce();
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "cms.page_created" }));
  });

  it("publishes only validated content and writes a publication audit entry", async () => {
    mocks.pageFindUnique.mockResolvedValue({
      id: "page_1",
      title: "Practice",
      seo,
      blocks,
      status: "IN_REVIEW",
    });
    const result = await publishCmsPage(superAdmin, "practice");
    expect(result.ok).toBe(true);
    expect(mocks.pageUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "PUBLISHED" }) }),
    );
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "cms.page_published" }));
  });

  it("never returns drafts or corrupt published JSON to the public", async () => {
    mocks.pageFindUnique.mockResolvedValueOnce({ key: "practice", title: "Practice", status: "DRAFT", seo, blocks, publishedAt: null, updatedAt: new Date(0) });
    expect(await getPublishedCmsPage("practice")).toBeNull();
    mocks.pageFindUnique.mockResolvedValueOnce({ key: "practice", title: "Practice", status: "PUBLISHED", seo, blocks: [{ type: "EVIL" }], publishedAt: new Date(0), updatedAt: new Date(0) });
    expect(await getPublishedCmsPage("practice")).toBeNull();
  });

  it("registers only schema-valid media and audits the registration", async () => {
    const valid = {
      storageKey: "2026/chart.png",
      provider: "LOCAL",
      mimeType: "image/png",
      byteSize: 1024,
      sha256: "a".repeat(64),
      altText: "EUR/USD chart",
    };
    expect((await registerMediaAsset(superAdmin, valid)).ok).toBe(true);
    expect(mocks.mediaCreate).toHaveBeenCalledOnce();
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "cms.media_registered" }));
  });

  it("imports the static FAQ content verbatim as a draft and refuses overwrite", async () => {
    const result = await importStaticFaqPage(superAdmin);
    expect(result).toEqual({ ok: true, data: { key: "faq" } });
    expect(mocks.pageCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          key: "faq",
          status: "DRAFT",
          blocks: expect.arrayContaining([expect.objectContaining({ type: "FAQ", heading: "Forex education" })]),
        }),
      }),
    );
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "cms.page_imported", targetId: "faq" }),
    );

    mocks.pageFindUnique.mockResolvedValueOnce({ id: "page_existing" });
    const duplicate = await importStaticFaqPage(superAdmin);
    expect(duplicate.ok).toBe(false);
  });

  it("serves only registered raster images by opaque id", async () => {
    expect(await getPublicMediaAsset("../etc/passwd")).toBeNull();
    expect(mocks.mediaFindUnique).not.toHaveBeenCalled();

    mocks.mediaFindUnique.mockResolvedValueOnce({ id: "cm_1", storageKey: "2026/x.svg", mimeType: "image/svg+xml", width: null, height: null, altText: "Unsafe" });
    expect(await getPublicMediaAsset("cm_1")).toBeNull();

    mocks.mediaFindUnique.mockResolvedValueOnce({ id: "cm_2", storageKey: "2026/x.png", mimeType: "image/png", width: 800, height: 600, altText: "Chart" });
    expect(await getPublicMediaAsset("cm_2")).toEqual(expect.objectContaining({ id: "cm_2", mimeType: "image/png" }));
  });

  it("lists revision history for authorized admins without exposing content", async () => {
    mocks.pageFindUnique.mockResolvedValueOnce({ id: "page_1" });
    mocks.revisionFindMany.mockResolvedValueOnce([
      { id: "rev_2", status: "PUBLISHED", note: "Published", createdAt: new Date("2026-01-01T00:00:00Z"), createdBy: { email: "owner@academy.example" } },
    ]);
    const result = await listCmsPageRevisions(admin, "practice");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data[0]).toMatchObject({ id: "rev_2", status: "PUBLISHED", actorEmail: "owner@academy.example" });
      expect(result.data[0]).not.toHaveProperty("blocks");
    }
  });
});
