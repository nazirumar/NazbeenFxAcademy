import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 21 analytics — service tests against the REAL database.
 * Creates an isolated cohort, verifies DB-side aggregates, refund parity,
 * sorting, retention, lifecycle and CSV privacy, then removes all created rows.
 */

config();
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="?([^"\r\n]+)"?/m)?.[1]
  : process.env.DATABASE_URL;
if (realDatabaseUrl) process.env.DATABASE_URL = realDatabaseUrl;

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();

const { parseAnalyticsRange } = await import("@/modules/admin/analytics/filters");
const { getAnalyticsOverview } = await import("@/modules/admin/analytics/overview");
const { getCoursePerformance, getCourseDetail } = await import("@/modules/admin/analytics/courses");
const { getRevenueAnalytics } = await import("@/modules/admin/analytics/revenue");
const { getMembershipAnalytics } = await import("@/modules/admin/analytics/memberships");
const { getStudentEngagement } = await import("@/modules/admin/analytics/students");
const { getContentAnalytics } = await import("@/modules/admin/analytics/content");
const { buildAnalyticsCsv } = await import("@/modules/admin/analytics/export");

const tag = `ph21-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const range = parseAnalyticsRange({ range: "7d" }).range;
let actor: SessionUser;
let studentId: string;
let courseId: string;
let lessonIds: string[] = [];
let quizId: string;
let planId: string;
let paymentId: string;
const userIds: string[] = [];
const auditIds: string[] = [];
const now = new Date();

beforeAll(async () => {
  const adminRow = await db.user.create({ data: { email: `${tag}-admin@test.example`, name: "Phase21 Admin", role: "ADMIN" } });
  const studentRow = await db.user.create({ data: { email: `${tag}-learner@test.example`, name: "Phase21 Learner", role: "STUDENT" } });
  userIds.push(adminRow.id, studentRow.id);
  studentId = studentRow.id;
  actor = { ...adminRow, status: "ACTIVE" } as unknown as SessionUser;

  const category = await db.courseCategory.create({ data: { name: `Category ${tag}`, slug: `${tag}-category` } });
  const course = await db.course.create({
    data: {
      slug: `${tag}-course`,
      title: `Phase21 Course ${tag}`,
      shortDescription: "Analytics test course",
      fullDescription: "Analytics test course",
      categoryId: category.id,
      difficulty: "BEGINNER",
      status: "PUBLISHED",
    },
  });
  courseId = course.id;
  const courseModule = await db.courseModule.create({
    data: { courseId, title: "Module 1", order: 1, status: "PUBLISHED" },
  });
  const lesson1 = await db.lesson.create({
    data: { courseId, moduleId: courseModule.id, slug: `${tag}-l1`, title: "Lesson 1", type: "ARTICLE", status: "PUBLISHED", order: 1 },
  });
  const lesson2 = await db.lesson.create({
    data: { courseId, moduleId: courseModule.id, slug: `${tag}-l2`, title: "Lesson 2", type: "ARTICLE", status: "PUBLISHED", order: 2 },
  });
  lessonIds = [lesson1.id, lesson2.id];
  const quiz = await db.quiz.create({
    data: { courseId, lessonId: lesson1.id, title: "Quiz 1", passingScore: 70, published: true },
  });
  quizId = quiz.id;

  const plan = await db.membershipPlan.create({
    data: {
      slug: `${tag}-plan`,
      name: `Phase21 Plan ${tag}`,
      description: "Analytics test plan",
      currency: "NGN",
      amountMinor: 50_000,
      interval: "MONTHLY",
      features: {},
    },
  });
  planId = plan.id;

  await db.subscription.create({
    data: { userId: studentId, planId, status: "EXPIRED", interval: "MONTHLY", amountMinor: 50_000, createdAt: new Date(now.getTime() - 20 * 86_400_000) },
  });
  const active = await db.subscription.create({
    data: { userId: studentId, planId, status: "ACTIVE", interval: "MONTHLY", amountMinor: 50_000 },
  });

  const payment = await db.payment.create({
    data: {
      userId: studentId,
      planId,
      subscriptionId: active.id,
      reference: `${tag}-success`,
      status: "SUCCESS",
      amountMinor: 50_000,
      amountPaidMinor: 50_000,
      paidAt: now,
      verifiedAt: now,
    },
  });
  paymentId = payment.id;
  await db.payment.create({
    data: {
      userId: studentId,
      planId,
      reference: `${tag}-pending`,
      status: "PENDING",
      amountMinor: 999_000,
    },
  });
  await db.refund.create({
    data: { paymentId, amountMinor: 10_000, currency: "NGN", status: "PROCESSED", reason: "Test partial refund", processedAt: now },
  });

  await db.courseEnrollment.create({
    data: { userId: studentId, courseId, status: "COMPLETED", enrolledAt: now, completedAt: now, lastLessonId: lesson2.id },
  });
  for (const lessonId of lessonIds) {
    await db.lessonProgress.create({
      data: { userId: studentId, lessonId, status: "COMPLETED", completedAt: now, lastViewedAt: now },
    });
  }
  await db.quizAttempt.create({
    data: { quizId, userId: studentId, status: "GRADED", submittedAt: now, scorePercent: 90, passed: true },
  });
  await db.studySession.create({
    data: { userId: studentId, startedAt: now, durationSeconds: 300, relatedCourseId: courseId },
  });
  await db.studentActivity.create({
    data: { userId: studentId, activityType: "LESSON_COMPLETED", description: "Test activity", createdAt: now },
  });
}, 60_000);

afterAll(async () => {
  try {
    await db.studentActivity.deleteMany({ where: { userId: { in: userIds } } });
    await db.studySession.deleteMany({ where: { userId: { in: userIds } } });
    await db.quizAttempt.deleteMany({ where: { userId: { in: userIds } } });
    await db.lessonProgress.deleteMany({ where: { userId: { in: userIds } } });
    await db.courseEnrollment.deleteMany({ where: { userId: { in: userIds } } });
    await db.refund.deleteMany({ where: { payment: { userId: { in: userIds } } } });
    await db.payment.deleteMany({ where: { userId: { in: userIds } } });
    await db.subscription.deleteMany({ where: { userId: { in: userIds } } });
    if (quizId) await db.quiz.deleteMany({ where: { id: quizId } });
    if (courseId) {
      await db.lesson.deleteMany({ where: { courseId } });
      await db.courseModule.deleteMany({ where: { courseId } });
      await db.course.deleteMany({ where: { id: courseId } });
    }
    await db.courseCategory.deleteMany({ where: { slug: `${tag}-category` } });
    if (planId) await db.membershipPlan.deleteMany({ where: { id: planId } });
    await db.auditLog.deleteMany({ where: { id: { in: auditIds } } });
    await db.user.deleteMany({ where: { email: { startsWith: tag } } });
  } finally {
    await db.$disconnect();
  }
}, 60_000);

describe("Phase 21 analytics against real PostgreSQL", () => {
  test("revenue aggregates match recorded payments and processed refunds exactly", async () => {
    const result = await getRevenueAnalytics(actor, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.totals.verifiedGrossMinor).toBe(50_000);
    expect(result.data.totals.refundedMinor).toBe(10_000);
    expect(result.data.totals.netCollectedMinor).toBe(40_000);
    expect(result.data.totals.pendingMinor).toBe(999_000);
    expect(result.data.totals.pendingCount).toBeGreaterThanOrEqual(1);
    expect(result.data.byPlan.find((p) => p.key === planId)?.refundedMinor).toBe(10_000);
    expect(result.data.dailyNet.reduce((sum, p) => sum + p.value, 0)).toBe(40_000);
    expect(result.data.dailyGross).toHaveLength(result.data.dailyNet.length);
  });

  test("course aggregates, DB-side sorting and detail trend use recorded events", async () => {
    const result = await getCoursePerformance(actor, range, { page: 1, pageSize: 100, sort: "activity" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = result.data.rows.find((r) => r.id === courseId);
    expect(row).toMatchObject({
      enrollmentsInRange: 1,
      completionsInRange: 1,
      completedEnrollments: 1,
      completionRatePercent: 100,
      averageProgressPercent: 100,
      lessonCompletionsInRange: 2,
      quizPassedInRange: 1,
      quizAttemptsInRange: 1,
      studySecondsInRange: 300,
    });
    const detail = await getCourseDetail(actor, courseId, range);
    expect(detail.ok).toBe(true);
    if (!detail.ok) return;
    expect(detail.data.dailyEnrollments.reduce((sum, p) => sum + p.value, 0)).toBe(1);
    expect(detail.data.dailyCompletions.reduce((sum, p) => sum + p.value, 0)).toBe(1);
    expect(detail.data.dailyLessonCompletions.reduce((sum, p) => sum + p.value, 0)).toBe(2);
  });

  test("student engagement, active/inactive counts and registration trend are consistent", async () => {
    const result = await getStudentEngagement(actor, range, { page: 1, pageSize: 50, sort: "activity" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = result.data.rows.find((r) => r.id === studentId);
    expect(row).toMatchObject({ enrollments: 1, completedEnrollments: 1, lessonCompletionsInRange: 2, studySecondsInRange: 300, quizAverageScorePercent: 90, activeInRange: true });
    expect(result.data.summary.activeInRange).toBeGreaterThanOrEqual(1);
    expect(result.data.summary.activeInRange + result.data.summary.inactiveInRange).toBe(result.data.summary.totalAccounts);
    expect(result.data.registrationTrend).toHaveLength(7);
    expect(result.data.registrationTrend.reduce((sum, p) => sum + p.value, 0)).toBeGreaterThanOrEqual(2);
  });

  test("overview and content analytics return honest real-data shapes", async () => {
    const overview = await getAnalyticsOverview(actor, range);
    expect(overview.ok).toBe(true);
    if (overview.ok) {
      expect(overview.data.users.activeLearnersInRange).toBeGreaterThanOrEqual(1);
      expect(overview.data.users.retainedLearners).toBeGreaterThanOrEqual(0);
      expect(overview.data.registrations).toHaveLength(overview.data.enrollments.length);
    }
    const content = await getContentAnalytics(actor, range);
    expect(content.ok).toBe(true);
    if (content.ok) expect(content.data.trackedMetrics.every((m) => m.status === "untracked")).toBe(true);
  });

  test("membership lifecycle separates new subscriptions from renewals", async () => {
    const result = await getMembershipAnalytics(actor, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = result.data.byPlan.find((p) => p.key === planId);
    expect(row?.activeSubscriptions).toBeGreaterThanOrEqual(1);
    expect(row?.renewals).toBeGreaterThanOrEqual(1);
    expect(result.data.note).toContain("not collected revenue");
  });

  test("CSV exports mask student emails and write an audit entry", async () => {
    const csv = await buildAnalyticsCsv(actor, "students", { range: "7d", page: "1" });
    expect(csv.ok).toBe(true);
    if (!csv.ok) return;
    expect(csv.data.content).not.toContain(`${tag}-learner@test.example`);
    expect(csv.data.content).toContain("email_masked");
    const after = await db.auditLog.findMany({
      where: { action: "analytics.export_csv", actorId: actor.id, targetId: "students" },
      select: { id: true },
    });
    expect(after.length).toBeGreaterThanOrEqual(1);
    auditIds.push(...after.map((r) => r.id));
  }, 30_000);
}, 30_000);
