import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/types/auth";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";

const mocks = vi.hoisted(() => ({
  $queryRawUnsafe: vi.fn(),
  user: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
  course: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
  courseEnrollment: { count: vi.fn(), groupBy: vi.fn() },
  subscription: { count: vi.fn(), groupBy: vi.fn() },
  payment: { aggregate: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
  refund: { aggregate: vi.fn(), findMany: vi.fn() },
  lesson: { findMany: vi.fn(), count: vi.fn(), groupBy: vi.fn() },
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
import { getCourseDetail, getCoursePerformance, parseCourseSort, parsePositiveInt } from "@/modules/admin/analytics/courses";
import { getContentAnalytics } from "@/modules/admin/analytics/content";
import { getStudentEngagement, parseStudentSort } from "@/modules/admin/analytics/students";
import { getAnalyticsOverview } from "@/modules/admin/analytics/overview";
import { getMembershipAnalytics } from "@/modules/admin/analytics/memberships";
import { buildAnalyticsCsv } from "@/modules/admin/analytics/export";

const admin: SessionUser = {
  id: "admin-1", name: "Admin", email: "admin@example.com", image: null,
  role: "ADMIN", status: "ACTIVE", emailVerified: null, createdAt: new Date("2020-01-01T00:00:00Z"),
};
const student: SessionUser = { ...admin, id: "student-1", role: "STUDENT" };
const range = parseAnalyticsRange({ range: "7d", now: new Date("2026-06-15T12:00:00Z") }).range;

const DAY = new Date("2026-06-15T00:00:00Z");

/** Routes raw aggregate SQL to deterministic results based on the fixed query shapes. */
function defaultRaw(sql: string): unknown[] {
  if (sql.includes("WITH enroll AS")) return [];
  if (sql.includes("COUNT(DISTINCT (lp.")) return [];
  if (sql.includes("COUNT(*) FILTER (WHERE a.")) return [{ total: 0, active: 0, previousActive: 0, retained: 0 }];
  if (sql.includes("COUNT(DISTINCT user_id)")) return [{ count: 0 }];
  if (sql.includes("COUNT(*)::bigint AS count FROM (")) return [{ count: 0 }];
  if (sql.includes("DATE_TRUNC('day', \"createdAt\")::date AS day, COUNT(*)")) return [{ day: DAY, value: 0 }];
  if (sql.includes("DATE_TRUNC('day', \"createdAt\")::date AS day,")) return [{ day: DAY, value: 0 }];
  if (sql.includes("DATE_TRUNC('day', \"enrolledAt\")")) return [{ day: DAY, value: 0 }];
  if (sql.includes('JOIN "payments" p ON p.id')) return [];
  if (sql.includes("WITH cohort AS")) return [];
  if (sql.includes('FILTER (WHERE "cancelledAt"')) return [];
  return [];
}

function resetMocks() {
  for (const key of Object.keys(mocks) as (keyof typeof mocks)[]) {
    const value = mocks[key];
    if (typeof value === "function") value.mockReset();
  }
  mocks.$queryRawUnsafe.mockImplementation((sql: string) => Promise.resolve(defaultRaw(sql)));
  mocks.user.groupBy.mockResolvedValue([]);
  mocks.user.count.mockResolvedValue(0);
  mocks.user.findMany.mockResolvedValue([]);
  mocks.course.count.mockResolvedValue(0);
  mocks.course.findMany.mockResolvedValue([]);
  mocks.course.findUnique.mockResolvedValue(null);
  mocks.courseEnrollment.count.mockResolvedValue(0);
  mocks.courseEnrollment.groupBy.mockResolvedValue([]);
  mocks.subscription.count.mockResolvedValue(0);
  mocks.subscription.groupBy.mockResolvedValue([]);
  mocks.payment.aggregate.mockResolvedValue({ _sum: { amountPaidMinor: 0, amountMinor: 0, discountMinor: 0 }, _count: { id: 0 } });
  mocks.payment.groupBy.mockResolvedValue([]);
  mocks.payment.count.mockResolvedValue(0);
  mocks.refund.aggregate.mockResolvedValue({ _sum: { amountMinor: 0 }, _count: { id: 0 } });
  mocks.refund.findMany.mockResolvedValue([]);
  mocks.membershipPlan.findMany.mockResolvedValue([]);
  mocks.lesson.findMany.mockResolvedValue([]);
  mocks.lesson.count.mockResolvedValue(0);
  mocks.lesson.groupBy.mockResolvedValue([]);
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
    expect((await getCourseDetail(student, "c1", range)).ok).toBe(false);
    expect((await getRevenueAnalytics(student, range)).ok).toBe(false);
    expect((await getMembershipAnalytics(student, range)).ok).toBe(false);
    expect((await getContentAnalytics(student, range)).ok).toBe(false);
    expect((await getStudentEngagement(student, range, {})).ok).toBe(false);
    expect((await buildAnalyticsCsv(student, "revenue", {})).ok).toBe(false);
    expect(mocks.$queryRawUnsafe).not.toHaveBeenCalled();
  });
});

describe("revenue analytics", () => {
  it("counts only verified payments and subtracts processed refunds; never counts pending or failed", async () => {
    mocks.payment.aggregate.mockImplementation(({ where }: { where: { status?: unknown } }) => {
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
    mocks.payment.count.mockResolvedValue(4);
    mocks.$queryRawUnsafe.mockImplementation((sql: string) => {
      if (sql.includes('JOIN "payments" p ON p.id')) return [{ planId: "plan-monthly", value: 50_000 }];
      if (sql.includes('FROM "refunds"')) return [{ day: DAY, value: 50_000 }];
      if (sql.includes('FROM "payments"')) return [{ day: DAY, value: 250_000 }];
      return [];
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
    expect(d.totals.abandonedCount).toBe(4);
    expect(d.totals.oneTimeGrossMinor).toBe(100_000);
    expect(d.totals.recurringGrossMinor).toBe(150_000);
    expect(d.dailyNet.find((p) => p.bucket === "2026-06-15")?.value).toBe(200_000);
    expect(d.dailyNet).toHaveLength(d.dailyGross.length);
    expect(d.dailyNet).toHaveLength(d.dailyRefunds.length);
    expect(d.byPlan.find((p) => p.key === "plan-monthly")?.refundedMinor).toBe(50_000);
    expect(d.note).toContain("abandoned payments are never revenue");
    expect(d.note).toContain("not treated as collected revenue");
  });

  it("preserves refund parity when net is negative and attribution spans plans without a row cap", async () => {
    mocks.payment.aggregate.mockResolvedValue({ _sum: { amountPaidMinor: 10_000, amountMinor: 10_000, discountMinor: 0 }, _count: { id: 1 } });
    mocks.payment.groupBy.mockImplementation(({ by }: { by: string[] }) => {
      if (by[0] === "currency") return [{ currency: "NGN", _count: { id: 1 } }];
      return [{ planId: "plan-once", _sum: { amountPaidMinor: 10_000, amountMinor: 10_000, discountMinor: 0 }, _count: { id: 1 } }];
    });
    mocks.refund.aggregate.mockResolvedValue({ _sum: { amountMinor: 35_000 }, _count: { id: 2 } });
    mocks.$queryRawUnsafe.mockImplementation((sql: string) => {
      if (sql.includes('JOIN "payments" p ON p.id')) {
        return [{ planId: "plan-once", value: 15_000 }, { planId: "plan-old", value: 20_000 }];
      }
      if (sql.includes('FROM "refunds"')) return [{ day: DAY, value: 35_000 }];
      if (sql.includes('FROM "payments"')) return [{ day: DAY, value: 10_000 }];
      return [];
    });
    mocks.membershipPlan.findMany.mockResolvedValue([
      { id: "plan-once", name: "Starter", slug: "starter", interval: "ONE_TIME", currency: "NGN" },
      { id: "plan-old", name: "Legacy", slug: "legacy", interval: "ONE_TIME", currency: "NGN" },
    ]);

    const result = await getRevenueAnalytics(admin, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.totals.netCollectedMinor).toBe(-25_000);
    expect(result.data.dailyNet.find((p) => p.bucket === "2026-06-15")?.value).toBe(-25_000);
    expect(result.data.byPlan.reduce((sum, r) => sum + r.refundedMinor, 0)).toBe(35_000);
    expect(result.data.byPlan.find((p) => p.key === "plan-old")).toMatchObject({ verifiedCount: 0, refundedMinor: 20_000 });
    expect(mocks.refund.findMany).not.toHaveBeenCalled();
  });

  it("returns a zero-filled empty dataset with no fake revenue", async () => {
    const result = await getRevenueAnalytics(admin, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.totals.verifiedGrossMinor).toBe(0);
    expect(result.data.totals.netCollectedMinor).toBe(0);
    expect(result.data.dailyGross.every((p) => p.value === 0)).toBe(true);
    expect(result.data.dailyNet).toHaveLength(7);
    expect(result.data.byPlan).toEqual([]);
  });
});

describe("course analytics", () => {
  it("computes course completion rate and average progress from real records", async () => {
    mocks.course.count.mockResolvedValue(1);
    mocks.course.findMany.mockResolvedValue([
      { id: "c1", title: "Course, \"A\"", slug: "course-a", status: "PUBLISHED", _count: { enrollments: 4 } },
      { id: "c2", title: "Other course", slug: "course-b", status: "PUBLISHED", _count: { enrollments: 0 } },
    ]);
    mocks.$queryRawUnsafe.mockImplementation((sql: string) => {
      if (sql.includes("WITH enroll AS")) return [{ id: "c1" }];
      if (sql.includes("COUNT(DISTINCT (lp.")) return [{ courseId: "c1", value: 6 }];
      return defaultRaw(sql);
    });
    mocks.courseEnrollment.groupBy.mockImplementation(({ by }: { by: string[] }) => {
      if (by.includes("status")) return [{ courseId: "c1", status: "COMPLETED", _count: { id: 3 } }];
      return [{ courseId: "c1", _count: { id: 2 } }];
    });
    mocks.lesson.groupBy.mockResolvedValue([{ courseId: "c1", _count: { id: 2 } }]);

    const result = await getCoursePerformance(admin, range, { page: 1, pageSize: 20, sort: "enrollments" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.rows).toHaveLength(1);
    expect(result.data.rows[0]?.completionRatePercent).toBe(75);
    expect(result.data.rows[0]?.completedEnrollments).toBe(3);
    expect(result.data.rows[0]?.averageProgressPercent).toBe(75); // 6 distinct pairs / (4 enrollments × 2 lessons)
    expect(result.data.total).toBe(1);
    // Sorting and pagination are delegated to PostgreSQL, never page-local.
    const orderSql = mocks.$queryRawUnsafe.mock.calls.find(([sql]) => String(sql).includes("WITH enroll AS"))?.[0] as string;
    expect(orderSql).toContain("ORDER BY COALESCE(e.value, 0) DESC");
    expect(orderSql).toContain("LIMIT $3 OFFSET $4");
  });

  it("returns empty rows with valid pagination metadata", async () => {
    const result = await getCoursePerformance(admin, range, { page: 3, pageSize: 10, sort: "completions" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.rows).toEqual([]);
    expect(result.data.page).toBe(3);
    expect(result.data.pageSize).toBe(10);
    expect(result.data.total).toBe(0);
  });

  it("builds a course detail view with real daily trend buckets", async () => {
    mocks.course.findUnique.mockResolvedValue({ id: "c1", title: "Course A", slug: "course-a", status: "PUBLISHED" });
    mocks.course.findMany.mockResolvedValue([{ id: "c1", title: "Course A", slug: "course-a", status: "PUBLISHED", _count: { enrollments: 1 } }]);
    mocks.$queryRawUnsafe.mockImplementation((sql: string) => {
      if (sql.includes('FROM "course_enrollments"') && sql.includes('"completedAt"')) return [{ day: DAY, value: 1 }];
      if (sql.includes('FROM "lesson_progress" lp')) return [{ day: DAY, value: 2 }];
      if (sql.includes('DATE_TRUNC(\'day\', "enrolledAt")')) return [{ day: DAY, value: 3 }];
      return defaultRaw(sql);
    });
    const result = await getCourseDetail(admin, "c1", range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.dailyEnrollments).toHaveLength(7);
    expect(result.data.dailyEnrollments.find((p) => p.bucket === "2026-06-15")?.value).toBe(3);
    expect(result.data.dailyCompletions.find((p) => p.bucket === "2026-06-15")?.value).toBe(1);
    expect(result.data.dailyLessonCompletions.find((p) => p.bucket === "2026-06-15")?.value).toBe(2);
  });

  it("rejects invalid course IDs and unknown courses", async () => {
    expect((await getCourseDetail(admin, "../etc/passwd", range)).ok).toBe(false);
    expect((await getCourseDetail(admin, "missing", range)).ok).toBe(false);
  });
});

describe("student analytics", () => {
  it("returns bounded, sorted student rows without financial fields", async () => {
    mocks.user.count.mockResolvedValue(1);
    mocks.user.findMany.mockResolvedValue([
      { id: "u1", name: "Learner", email: "learner@example.com", status: "ACTIVE", createdAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    mocks.courseEnrollment.groupBy.mockResolvedValue([{ userId: "u1", status: "ACTIVE", _count: { id: 2 } }]);
    mocks.lessonProgress.groupBy.mockResolvedValue([{ userId: "u1", _count: { id: 5 } }]);
    mocks.studySession.groupBy.mockResolvedValue([{ userId: "u1", _sum: { durationSeconds: 600 } }]);
    mocks.quizAttempt.groupBy.mockResolvedValue([{ userId: "u1", passed: true, _count: { id: 1, scorePercent: 1 }, _sum: { scorePercent: 80 } }]);
    mocks.studentActivity.groupBy.mockResolvedValue([{ userId: "u1", _max: { createdAt: new Date("2026-06-15T00:00:00Z") } }]);
    const result = await getStudentEngagement(admin, range, { sort: "activity" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.rows[0]).toMatchObject({ enrollments: 2, lessonCompletionsInRange: 5, studySecondsInRange: 600, quizAttemptsInRange: 1, quizAverageScorePercent: 80, activeInRange: true });
    expect(result.data.summary.totalAccounts).toBe(0);
    expect(JSON.stringify(result.data.rows[0])).not.toMatch(/amount|payment|balance/i);
  });

  it("returns an empty cohort and registration trend without fake activity", async () => {
    const result = await getStudentEngagement(admin, range, { sort: "recent" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.rows).toEqual([]);
    expect(result.data.summary).toMatchObject({ activeInRange: 0, inactiveInRange: 0, retentionPercent: null });
    expect(result.data.registrationTrend).toHaveLength(7);
  });

  it("ignores malformed registration dates and flags the filter", async () => {
    const result = await getStudentEngagement(admin, range, { registeredFrom: "not-a-date", registeredTo: "2026-02-30", planId: "../bad" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.filters.invalidRegistrationRange).toBe(true);
    expect(result.data.filters.applied).toMatchObject({ registeredFrom: null, registeredTo: null, planId: null });
  });

  it("clamps student sort keys", () => {
    expect(parseStudentSort(undefined)).toBe("recent");
    expect(parseStudentSort("drop_table")).toBe("recent");
    expect(parseStudentSort("activity")).toBe("activity");
  });
});

describe("membership lifecycle analytics", () => {
  it("counts new subscriptions, renewals, cancellations and expirations from recorded rows", async () => {
    mocks.membershipPlan.findMany.mockResolvedValue([
      { id: "plan-monthly", name: "Pro", interval: "MONTHLY", currency: "NGN" },
    ]);
    mocks.subscription.groupBy.mockImplementation(({ by }: { by: string[] }) => {
      if (by[0] === "status") return [
        { status: "ACTIVE", _count: { id: 2 } },
        { status: "CANCELLED", _count: { id: 1 } },
      ];
      return [{ planId: "plan-monthly", _count: { id: 2 } }];
    });
    mocks.subscription.count.mockResolvedValue(4);
    mocks.payment.count.mockResolvedValue(3);
    mocks.$queryRawUnsafe.mockImplementation((sql: string) => {
      if (sql.includes("WITH cohort AS")) return [{ planId: "plan-monthly", newSubscriptions: 5, renewals: 2 }];
      if (sql.includes('FILTER (WHERE "cancelledAt"')) return [{ planId: "plan-monthly", cancellations: 1, expirations: 2 }];
      return defaultRaw(sql);
    });
    const result = await getMembershipAnalytics(admin, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.totals).toMatchObject({ activeSubscriptions: 4, newSubscriptions: 5, renewals: 2, cancellationsInRange: 1, expirationsInRange: 2, failedPayments: 3 });
    expect(result.data.byPlan[0]).toMatchObject({ label: "Pro", activeSubscriptions: 2, newSubscriptions: 5, renewals: 2, cancellations: 1, expirations: 2 });
    expect(result.data.note).toContain("not collected revenue");
  });

  it("returns empty lifecycle data without estimates", async () => {
    const result = await getMembershipAnalytics(admin, range);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.byPlan).toEqual([]);
    expect(result.data.totals.newSubscriptions).toBe(0);
    expect(result.data.totals.activeSubscriptions).toBe(0);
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

  it("validates datasets and escapes CSV cells including formula prefixes", async () => {
    expect((await buildAnalyticsCsv(admin, "unknown", {})).ok).toBe(false);
    mocks.course.count.mockResolvedValue(1);
    mocks.$queryRawUnsafe.mockImplementation((sql: string) => {
      if (sql.includes("WITH enroll AS")) return [{ id: "c1" }];
      return defaultRaw(sql);
    });
    mocks.course.findMany.mockResolvedValue([
      { id: "c1", title: "=CMD|' /C calc'!A0", slug: "c1", status: "PUBLISHED", _count: { enrollments: 1 } },
    ]);
    const result = await buildAnalyticsCsv(admin, "courses", { range: "7d" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.content).toContain("'=CMD|' /C calc'!A0");
    expect(result.data.filename).toContain("nazbeen-analytics-courses");
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "analytics.export_csv" }));
    mocks.course.findMany.mockResolvedValue([
      { id: "c1", title: 'Course, "Quoted"', slug: "c1", status: "PUBLISHED", _count: { enrollments: 1 } },
    ]);
    const quoted = await buildAnalyticsCsv(admin, "courses", { range: "7d" });
    expect(quoted.ok && quoted.data.content).toContain('"Course, ""Quoted"""');
  });

  it("masks student emails in the student CSV export", async () => {
    mocks.user.findMany.mockResolvedValue([
      { id: "u1", name: "Learner", email: "sensitive.user@example.com", status: "ACTIVE", createdAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    const result = await buildAnalyticsCsv(admin, "students", { range: "7d" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.content).toContain("se***@e***");
    expect(result.data.content).not.toContain("sensitive.user@example.com");
  });

  it("clamps sorting and pagination helpers", () => {
    expect(parseCourseSort(undefined)).toBe("enrollments");
    expect(parseCourseSort("drop_table")).toBe("enrollments");
    expect(parsePositiveInt("-5", 20, 100)).toBe(20);
    expect(parsePositiveInt("999", 20, 100)).toBe(100);
  });
});
