import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/types/auth";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";

const mocks = vi.hoisted(() => ({
  $queryRawUnsafe: vi.fn(),
  user: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
  course: { count: vi.fn(), findMany: vi.fn() },
  courseEnrollment: { count: vi.fn(), groupBy: vi.fn() },
  subscription: { count: vi.fn() },
  payment: { aggregate: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
  refund: { aggregate: vi.fn(), findMany: vi.fn() },
  lesson: { findMany: vi.fn(), count: vi.fn() },
  lessonProgress: { groupBy: vi.fn() },
  quizAttempt: { groupBy: vi.fn() },
  membershipPlan: { findMany: vi.fn() },
  studySession: { groupBy: vi.fn() },
  studentActivity: { groupBy: vi.fn() },
  cmsPage: { count: vi.fn() },
  mediaAsset: { count: vi.fn() },
  lessonAttachment: { count: vi.fn() },
  auditLog: { findMany: vi.fn() },
  writeAudit: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: mocks }));
vi.mock("@/lib/audit", () => ({ writeAudit: mocks.writeAudit }));

import { getRevenueAnalytics } from "@/modules/admin/analytics/revenue";
import { getCoursePerformance, parseCourseSort, parsePositiveInt } from "@/modules/admin/analytics/courses";
import { getContentAnalytics } from "@/modules/admin/analytics/content";
import { getStudentEngagement } from "@/modules/admin/analytics/students";
import { getAnalyticsOverview } from "@/modules/admin/analytics/overview";
import { buildAnalyticsCsv } from "@/modules/admin/analytics/export";

const admin: SessionUser = {
  id: "admin-1", name: "Admin", email: "admin@example.com", image: null,
  role: "ADMIN", status: "ACTIVE", emailVerified: null, createdAt: new Date("2020-01-01T00:00:00Z"),
};
const student: SessionUser = { ...admin, id: "student-1", role: "STUDENT" };
const range = parseAnalyticsRange({ range: "7d", now: new Date("2026-06-15T12:00:00Z") }).range;

function resetMocks() {
  for (const key of Object.keys(mocks) as (keyof typeof mocks)[]) {
    const value = mocks[key];
    if (typeof value === "function") value.mockReset();
  }
  mocks.$queryRawUnsafe.mockResolvedValue([]);
  mocks.user.groupBy.mockResolvedValue([]);
  mocks.user.count.mockResolvedValue(0);
  mocks.user.findMany.mockResolvedValue([]);
  mocks.course.count.mockResolvedValue(0);
  mocks.course.findMany.mockResolvedValue([]);
  mocks.courseEnrollment.count.mockResolvedValue(0);
  mocks.courseEnrollment.groupBy.mockResolvedValue([]);
  mocks.subscription.count.mockResolvedValue(0);
  mocks.payment.aggregate.mockResolvedValue({ _sum: { amountPaidMinor: 0, amountMinor: 0, discountMinor: 0 }, _count: { id: 0 } });
  mocks.payment.groupBy.mockResolvedValue([]);
  mocks.payment.count.mockResolvedValue(0);
  mocks.refund.aggregate.mockResolvedValue({ _sum: { amountMinor: 0 }, _count: { id: 0 } });
  mocks.refund.findMany.mockResolvedValue([]);
  mocks.membershipPlan.findMany.mockResolvedValue([]);
  mocks.lesson.findMany.mockResolvedValue([]);
  mocks.lesson.count.mockResolvedValue(0);
  mocks.lessonProgress.groupBy.mockResolvedValue([]);
  mocks.quizAttempt.groupBy.mockResolvedValue([]);
  mocks.studySession.groupBy.mockResolvedValue([]);
  mocks.studentActivity.groupBy.mockResolvedValue([]);
  mocks.cmsPage.count.mockResolvedValue(0);
  mocks.mediaAsset.count.mockResolvedValue(0);
  mocks.lessonAttachment.count.mockResolvedValue(0);
  mocks.auditLog.findMany.mockResolvedValue([]);
  mocks.writeAudit.mockResolvedValue({ id: "audit-1" });
}

beforeEach(resetMocks);

describe("analytics authorization", () => {
  it("denies non-admin actors across every analytics module", async () => {
    expect((await getAnalyticsOverview(student, range)).ok).toBe(false);
    expect((await getCoursePerformance(student, range, {})).ok).toBe(false);
    expect((await getRevenueAnalytics(student, range)).ok).toBe(false);
    expect((await getContentAnalytics(student, range)).ok).toBe(false);
    expect((await getStudentEngagement(student, range, {})).ok).toBe(false);
    expect((await buildAnalyticsCsv(student, "revenue", {})).ok).toBe(false);
    expect(mocks.$queryRawUnsafe).not.toHaveBeenCalled();
  });
});

describe("revenue analytics", () => {
  it("counts only verified payments and subtracts processed refunds; never counts pending or failed", async () => {
    mocks.payment.aggregate.mockImplementation(({ where }: { where: { status: unknown } }) => {
      if (where.status === "PENDING") return { _sum: { amountMinor: 999_000 }, _count: { id: 2 } };
      return { _sum: { amountPaidMinor: 250_000, amountMinor: 250_000, discountMinor: 10_000 }, _count: { id: 3 } };
    });
    mocks.payment.groupBy.mockImplementation(({ by }: { by: string[] }) => {
      if (by[0] === "currency") return [{ currency: "NGN", _count: { id: 3 } }];
      return [
        { planId: "plan-once", _sum: { amountPaidMinor: 100_000, amountMinor: 100_000, discountMinor: 0 }, _count: { id: 1 } },
        { planId: "plan-monthly", _sum: { amountPaidMinor: 150_000, amountMinor: 150_000, discountMinor: 10_000 }, _count: { id: 2 } },
      ];
    });
    mocks.refund.aggregate.mockResolvedValue({ _sum: { amountMinor: 50_000 }, _count: { id: 1 } });
    mocks.refund.findMany.mockResolvedValue([{ amountMinor: 50_000, payment: { planId: "plan-monthly" } }]);
    mocks.payment.count.mockResolvedValue(4);
    mocks.$queryRawUnsafe.mockImplementation((sql: string) => {
      if (sql.includes('FROM "refunds"')) return [{ day: new Date("2026-06-15T00:00:00Z"), value: 50_000 }];
      return [{ day: new Date("2026-06-15T00:00:00Z"), value: 250_000 }];
    });
    mocks.membershipPlan.findMany.mockResolvedValue([
      { id: "plan-once", name: "Starter", slug: "starter", interval: "ONE_TIME", currency: "NGN" },
      { id: "plan-monthly", name: "Pro", slug: "pro", interval: "MONTHLY", currency: "NGN" },
    ]);

    const result = await getRevenueAnalytics(admin, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const d = result.data;
    expect(d.totals.verifiedGrossMinor).toBe(250_000);
    expect(d.totals.refundedMinor).toBe(50_000);
    expect(d.totals.netCollectedMinor).toBe(200_000);
    expect(d.totals.pendingMinor).toBe(999_000);
    expect(d.totals.failedCount).toBe(4);
    expect(d.totals.oneTimeGrossMinor).toBe(100_000);
    expect(d.totals.recurringGrossMinor).toBe(150_000);
    expect(d.dailyNet.find((p) => p.bucket === "2026-06-15")?.value).toBe(200_000);
    expect(d.note).toContain("not treated as collected revenue");
  });
});

describe("course and student analytics", () => {
  it("computes course completion rate from real enrollment records", async () => {
    mocks.course.count.mockResolvedValue(1);
    mocks.course.findMany.mockResolvedValue([
      { id: "c1", title: "Course, \"A\"", slug: "course-a", status: "PUBLISHED", _count: { enrollments: 4 } },
    ]);
    mocks.courseEnrollment.groupBy.mockImplementation(({ by }: { by: string[] }) => {
      if (by.includes("status")) return [{ courseId: "c1", status: "COMPLETED", _count: { id: 3 } }];
      return [{ courseId: "c1", _count: { id: 2 } }];
    });
    const result = await getCoursePerformance(admin, range, {});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.rows[0]?.completionRatePercent).toBe(75);
    expect(result.data.rows[0]?.completedEnrollments).toBe(3);
  });

  it("returns bounded, sorted student rows without financial fields", async () => {
    mocks.user.count.mockResolvedValue(1);
    mocks.user.findMany.mockResolvedValue([
      { id: "u1", name: "Learner", email: "learner@example.com", status: "ACTIVE", createdAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    mocks.courseEnrollment.groupBy.mockResolvedValue([{ userId: "u1", status: "ACTIVE", _count: { id: 2 } }]);
    mocks.lessonProgress.groupBy.mockResolvedValue([{ userId: "u1", _count: { id: 5 } }]);
    mocks.studySession.groupBy.mockResolvedValue([{ userId: "u1", _sum: { durationSeconds: 600 } }]);
    mocks.quizAttempt.groupBy.mockResolvedValue([{ userId: "u1", _count: { id: 1 } }]);
    mocks.studentActivity.groupBy.mockResolvedValue([{ userId: "u1", _max: { createdAt: new Date("2026-06-15T00:00:00Z") } }]);
    const result = await getStudentEngagement(admin, range, { sort: "activity" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.rows[0]).toMatchObject({ enrollments: 2, lessonCompletionsInRange: 5, studySecondsInRange: 600, quizAttemptsInRange: 1 });
    expect(JSON.stringify(result.data.rows[0])).not.toMatch(/amount|payment|balance/i);
  });
});

describe("content performance honesty and export", () => {
  it("reports content usage as untracked and inventory as counts only", async () => {
    mocks.cmsPage.count.mockImplementation((args?: { where?: { status: string } }) => Promise.resolve(args?.where ? 3 : 5));
    mocks.lesson.count.mockResolvedValue(12);
    mocks.mediaAsset.count.mockResolvedValue(4);
    mocks.lessonAttachment.count.mockResolvedValue(2);
    const result = await getContentAnalytics(admin, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.trackedMetrics.every((m) => m.status === "untracked")).toBe(true);
    expect(result.data.inventory).toEqual({ publishedCmsPages: 3, totalCmsPages: 5, mediaAssets: 4, lessonAttachments: 2, publishedLessons: 12 });
  });

  it("validates datasets and escapes CSV cells", async () => {
    expect((await buildAnalyticsCsv(admin, "unknown", {})).ok).toBe(false);
    mocks.course.count.mockResolvedValue(1);
    mocks.course.findMany.mockResolvedValue([
      { id: "c1", title: 'Course, "Quoted"', slug: "c1", status: "PUBLISHED", _count: { enrollments: 1 } },
    ]);
    const result = await buildAnalyticsCsv(admin, "courses", { range: "7d" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.content).toContain('"Course, ""Quoted"""');
    expect(result.data.filename).toContain("nazbeen-analytics-courses");
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "analytics.export_csv" }));
  });

  it("clamps sorting and pagination helpers", () => {
    expect(parseCourseSort(undefined)).toBe("enrollments");
    expect(parseCourseSort("drop_table")).toBe("enrollments");
    expect(parsePositiveInt("-5", 20, 100)).toBe(20);
    expect(parsePositiveInt("999", 20, 100)).toBe(100);
  });
});
