import { z } from "zod";

/**
 * CMS persistence schemas (foundation).
 *
 * Content is modeled as typed blocks and sanitized plain text/markdown — never
 * arbitrary HTML/CSS/JS. These schemas are pure so they can be shared by admin
 * forms, server actions and future DB-backed services. No Prisma models or
 * migrations are introduced in this stage.
 */

export const cmsSlugSchema = z
  .string()
  .trim()
  .min(2, "Slug must be at least 2 characters")
  .max(80, "Slug must be at most 80 characters")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens");

export const cmsPageKeySchema = cmsSlugSchema;

export const cmsPageStatusSchema = z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"]);
export type CmsPageStatus = z.infer<typeof cmsPageStatusSchema>;

export const seoMetaSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().min(20).max(300).optional(),
  canonicalPath: z
    .string()
    .trim()
    .regex(/^\/[^\s]*$/, "Canonical path must start with / and contain no spaces")
    .max(300)
    .optional(),
  noIndex: z.boolean().default(false),
  ogImageAssetId: z.string().trim().max(64).optional(),
});
export type SeoMetaInput = z.input<typeof seoMetaSchema>;
export type SeoMeta = z.output<typeof seoMetaSchema>;

const safeText = z.string().trim();
const safeHeading = z.string().trim().min(2).max(160);
const safeBody = z.string().trim().min(1).max(12_000);

const heroBlockSchema = z.object({
  type: z.literal("HERO"),
  eyebrow: safeText.max(120).optional(),
  heading: safeHeading,
  description: safeBody.max(800),
  primaryCtaLabel: safeText.max(80).optional(),
  primaryCtaHref: z.string().trim().regex(/^\/[^\s]*$/).max(300).optional(),
  secondaryCtaLabel: safeText.max(80).optional(),
  secondaryCtaHref: z.string().trim().regex(/^\/[^\s]*$/).max(300).optional(),
  imageAssetId: z.string().trim().max(64).optional(),
});

const richTextBlockSchema = z.object({
  type: z.literal("RICH_TEXT"),
  heading: safeHeading.optional(),
  /** Markdown/plain text only. Rendered by allowlisted React components. */
  body: safeBody,
});

const linkListBlockSchema = z.object({
  type: z.literal("LINK_LIST"),
  heading: safeHeading.optional(),
  links: z
    .array(
      z.object({
        label: safeText.min(1).max(120),
        href: z.string().trim().regex(/^\/[^\s]*$/, "Use an internal path starting with /").max(300),
        description: safeText.max(300).optional(),
      }),
    )
    .min(1)
    .max(30),
});

const faqBlockSchema = z.object({
  type: z.literal("FAQ"),
  heading: safeHeading.optional(),
  items: z
    .array(
      z.object({
        question: safeHeading,
        answer: safeBody.max(2000),
      }),
    )
    .min(1)
    .max(50),
});

const featureGridBlockSchema = z.object({
  type: z.literal("FEATURE_GRID"),
  heading: safeHeading.optional(),
  items: z
    .array(
      z.object({
        title: safeHeading,
        description: safeBody.max(1000),
        imageAssetId: z.string().trim().max(64).optional(),
        href: z.string().trim().regex(/^\/[^\s]*$/).max(300).optional(),
      }),
    )
    .min(1)
    .max(30),
});

export const cmsBlockSchema = z.discriminatedUnion("type", [
  heroBlockSchema,
  richTextBlockSchema,
  linkListBlockSchema,
  faqBlockSchema,
  featureGridBlockSchema,
]);
export type CmsBlock = z.output<typeof cmsBlockSchema>;

export const cmsPageSchema = z.object({
  key: cmsPageKeySchema,
  title: z.string().trim().min(3).max(160),
  status: cmsPageStatusSchema,
  seo: seoMetaSchema.default({ noIndex: false }),
  blocks: z.array(cmsBlockSchema).min(1).max(60),
});
export type CmsPageInput = z.input<typeof cmsPageSchema>;
export type CmsPage = z.output<typeof cmsPageSchema>;

export const mediaAssetSchema = z.object({
  storageKey: z.string().trim().min(1).max(500),
  provider: z.enum(["LOCAL", "OBJECT_STORAGE"]),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "image/avif"]),
  byteSize: z.number().int().positive().max(5 * 1024 * 1024),
  width: z.number().int().positive().max(20_000).optional(),
  height: z.number().int().positive().max(20_000).optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  altText: z.string().trim().min(1).max(200),
  caption: z.string().trim().max(500).optional(),
});
export type MediaAssetInput = z.output<typeof mediaAssetSchema>;

/** Blocks are re-validated on every read so corrupt JSON cannot reach the UI. */
export function parseCmsBlocks(raw: unknown): CmsBlock[] | null {
  const parsed = z.array(cmsBlockSchema).min(1).max(60).safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseSeoMeta(raw: unknown): SeoMeta | null {
  const parsed = seoMetaSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : null;
}
