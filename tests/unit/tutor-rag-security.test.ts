import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { config } from "dotenv";

/**
 * Phase 09 RAG ACCESS SECURITY — service-level tests against the REAL
 * database (vitest stubs `server-only`, so the retrieval service can be
 * exercised directly). Controlled fixtures verify the three-layer access
 * filter in src/modules/tutor/knowledge.ts:
 *   - draft (unpublished) course knowledge is never retrievable (for anyone)
 *   - premium course knowledge is denied without entitlement
 *   - enrolled premium users DO retrieve it, with attribution
 *   - unapproved sources are never retrievable
 *   - guessing a lesson id cannot bypass the filter
 *   - empty/irrelevant queries return no chunks (no grounding = no answer)
 */

config();
// tests/setup.ts pre-fills a placeholder DATABASE_URL (??=) before this
// module runs — override it with the real local DB from .env.
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1]
  : process.env.DATABASE_URL;
process.env.DATABASE_URL = realDatabaseUrl;

// knowledge.ts imports `isAdmin` from @/lib/authorization, which pulls in
// next-auth (unavailable outside Next). Stub it faithfully for the tests:
// ADMIN/SUPER_ADMIN counts as admin — same semantics as production.
vi.mock("@/lib/authorization", () => ({
  isAdmin: (user: { role?: string } | null | undefined): boolean =>
    user?.role === "ADMIN" || user?.role === "SUPER_ADMIN",
}));

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
const { retrieveKnowledge } = await import("@/modules/tutor/knowledge");
const { processSource } = await import("@/modules/tutor/pipeline");

let suffix: string;
let courseId: string;
let draftCourseId: string;
let lessonId: string;
let draftLessonId: string;
let sourceId: string;
let draftSourceId: string;
let unapprovedSourceId: string;
let premiumUserId: string;
let freeUserId: string;
let adminUserId: string;

async function asUser(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true, emailVerified: true },
  });
  if (!user) throw new Error("Fixture user missing");
  // retrieveKnowledge only reads identity fields; cast to the app type.
  return user as unknown as import("@/types/auth").SessionUser;
}

beforeAll(async () => {
  suffix = randomUUID().slice(0, 8);
  const adminUser = await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } });
  if (!adminUser) throw new Error("Seeded admin missing — run the DB seed first.");
  adminUserId = adminUser.id;
  const category = await db.courseCategory.findFirst({ select: { id: true } });
  if (!category) throw new Error("Course category missing — run the course seed first.");

  // Published PREMIUM course + lesson + APPROVED source, indexed via the
  // real pipeline.
  courseId = (
    await db.course.create({
      data: {
        slug: `tutor-sec-premium-${suffix}`,
        title: "Tutor Security Premium Fixture",
        shortDescription: "Fixture",
        fullDescription: "Fixture course for RAG security tests.",
        categoryId: category.id,
        difficulty: "INTERMEDIATE",
        access: "PREMIUM",
        status: "PUBLISHED",
      },
      select: { id: true },
    })
  ).id;
  const premiumModule = await db.courseModule.create({
    data: { courseId, title: "Module A", order: 1, status: "PUBLISHED" },
    select: { id: true },
  });
  lessonId = (
    await db.lesson.create({
      data: {
        courseId,
        moduleId: premiumModule.id,
        slug: `tutor-sec-lesson-${suffix}`,
        title: "Premium spread mechanics",
        type: "ARTICLE",
        status: "PUBLISHED",
        order: 1,
        contentHtml: "<p>The bid-ask spread is the difference between the buy and sell price. Zephyrine quartz calibration: spread cost multiplies with trade frequency in fixture material.</p>",
      },
      select: { id: true },
    })
  ).id;
  sourceId = (
    await db.knowledgeSource.create({
      data: {
        title: "Lesson: Premium spread mechanics",
        sourceType: "LESSON",
        accessLevel: "PREMIUM",
        approval: "APPROVED",
        status: "PENDING",
        courseId,
        lessonId,
        createdById: adminUserId,
        approvedById: adminUserId,
      },
      select: { id: true },
    })
  ).id;
  expect(await processSource(sourceId)).toBe("READY");

  // DRAFT course + lesson + APPROVED source — must never be retrievable.
  draftCourseId = (
    await db.course.create({
      data: {
        slug: `tutor-sec-draft-${suffix}`,
        title: "Tutor Security Draft Fixture",
        shortDescription: "Fixture",
        fullDescription: "Draft course fixture.",
        categoryId: category.id,
        difficulty: "BEGINNER",
        access: "FREE",
        status: "DRAFT",
      },
      select: { id: true },
    })
  ).id;
  const draftModule = await db.courseModule.create({
    data: { courseId: draftCourseId, title: "Module D", order: 1, status: "PUBLISHED" },
    select: { id: true },
  });
  draftLessonId = (
    await db.lesson.create({
      data: {
        courseId: draftCourseId,
        moduleId: draftModule.id,
        slug: `tutor-sec-draft-lesson-${suffix}`,
        title: "Secret draft content",
        type: "ARTICLE",
        order: 1,
        status: "PUBLISHED",
        contentHtml: "<p>Draft-only margin call policy that must never be indexed to students.</p>",
      },
      select: { id: true },
    })
  ).id;
  draftSourceId = (
    await db.knowledgeSource.create({
      data: {
        title: "Lesson: Secret draft content",
        sourceType: "LESSON",
        accessLevel: "PUBLIC",
        approval: "APPROVED",
        status: "PENDING",
        courseId: draftCourseId,
        lessonId: draftLessonId,
        createdById: adminUserId,
        approvedById: adminUserId,
      },
      select: { id: true },
    })
  ).id;
  expect(await processSource(draftSourceId)).toBe("READY");

  // UNAPPROVED source — never retrievable regardless of content.
  unapprovedSourceId = (
    await db.knowledgeSource.create({
      data: {
        title: "Unapproved external note",
        sourceType: "NOTE",
        accessLevel: "PUBLIC",
        approval: "PENDING_APPROVAL",
        status: "PENDING",
        extractedText: "Unapproved liquidity pairing rules that must stay hidden until an admin approves them.",
        createdById: adminUserId,
      },
      select: { id: true },
    })
  ).id;

  const free = await db.user.create({
    data: { name: "Free Fixture", email: `tutor-sec-free-${suffix}@nazbeen.test`, passwordHash: "x", role: "STUDENT", emailVerified: new Date() },
    select: { id: true },
  });
  freeUserId = free.id;
  const premium = await db.user.create({
    data: { name: "Premium Fixture", email: `tutor-sec-pro-${suffix}@nazbeen.test`, passwordHash: "x", role: "STUDENT", emailVerified: new Date() },
    select: { id: true },
  });
  premiumUserId = premium.id;
  await db.courseEnrollment.create({
    data: { userId: premiumUserId, courseId, status: "ACTIVE" },
    select: { id: true },
  });
}, 60_000);

afterAll(async () => {
  // A timed-out beforeAll leaves some fixture ids undefined — never pass
  // undefined into `in` (Prisma rejects it), and only delete what exists.
  const courseIds = [courseId, draftCourseId].filter((id): id is string => Boolean(id));
  if (courseIds.length > 0) {
    await db.course.deleteMany({ where: { id: { in: courseIds } } });
  }
  if (unapprovedSourceId) {
    await db.knowledgeSource.deleteMany({ where: { id: unapprovedSourceId } });
  }
  const userIds = [freeUserId, premiumUserId].filter((id): id is string => Boolean(id));
  if (userIds.length > 0) {
    await db.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await db.$disconnect();
}, 60_000);

describe("RAG access security (real DB)", () => {
  test("premium course knowledge is DENIED for a non-enrolled student", async () => {
    const user = await asUser(freeUserId);
    const chunks = await retrieveKnowledge(user, "zephyrine quartz calibration spread cost multiplies", {});
    expect(chunks.find((chunk) => chunk.sourceId === sourceId)).toBeUndefined();
  });

  test("premium course knowledge IS retrievable for an enrolled student", async () => {
    const user = await asUser(premiumUserId);
    const chunks = await retrieveKnowledge(user, "zephyrine quartz calibration spread cost multiplies", {});
    const hit = chunks.find((chunk) => chunk.sourceId === sourceId);
    expect(hit).toBeDefined();
    expect(hit!.lessonTitle).toContain("Premium spread mechanics");
    expect(hit!.content).toContain("bid-ask spread");
    expect(hit!.courseTitle).toBe("Tutor Security Premium Fixture");
    expect(hit!.lessonSlug).toContain("tutor-sec-lesson-");
  });

  test("draft (unpublished) course knowledge is NEVER retrievable — even enrolled or admin", async () => {
    for (const userId of [premiumUserId, adminUserId]) {
      const user = await asUser(userId);
      const chunks = await retrieveKnowledge(user, "draft-only margin call policy that must never be indexed", {});
      expect(chunks.find((chunk) => chunk.sourceId === draftSourceId)).toBeUndefined();
    }
  });

  test("unapproved sources are never retrievable — even for admin", async () => {
    const adminUser = await asUser(adminUserId);
    const chunks = await retrieveKnowledge(adminUser, "unapproved liquidity pairing rules that must stay hidden", {});
    expect(chunks.find((chunk) => chunk.sourceId === unapprovedSourceId)).toBeUndefined();
  });

  test("querying with a guessed premium lesson id does not bypass access", async () => {
    const free = await asUser(freeUserId);
    expect(await retrieveKnowledge(free, "bid-ask spread", { lessonId })).toEqual([]);
    const enrolled = await asUser(premiumUserId);
    expect((await retrieveKnowledge(enrolled, "bid-ask spread", { lessonId })).length).toBeGreaterThan(0);
  });

  test("keyword retrieval + attribution work end-to-end for the authorized user", async () => {
    const user = await asUser(premiumUserId);
    const chunks = await retrieveKnowledge(user, "zephyrine quartz calibration", { courseId });
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0]!.sourceType).toBe("LESSON");
    expect(chunks[0]!.courseTitle).toBe("Tutor Security Premium Fixture");
  });

  test("empty/irrelevant queries return no chunks (no grounding = no answer)", async () => {
    const user = await asUser(premiumUserId);
    expect(await retrieveKnowledge(user, "quantum chromodynamics appendix", {})).toEqual([]);
    expect(await retrieveKnowledge(user, "x", {})).toEqual([]);
  });
});
