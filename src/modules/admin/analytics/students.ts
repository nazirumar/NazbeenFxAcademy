import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { EnrollmentStatus } from "@prisma/client";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
import { parseIsoDate } from "./filters";
import { fillDailyPoints, toMap, type MetricPoint } from "./queries";
import type { MetricsResult } from "./overview";
import { parsePositiveInt } from "./courses";

export interface StudentEngagementRow {
  id: string;
  name: string | null;
  email: string | null;
  status: string;
  createdAt: Date;
  enrollments: number;
  completedEnrollments: number;
  lessonCompletionsInRange: number;
  studySecondsInRange: number;
  quizAttemptsInRange: number;
  quizPassedInRange: number;
  quizAverageScorePercent: number | null;
  lastActivityAt: Date | null;
  activeInRange: boolean;
}

export interface StudentEngagement {
  range: AnalyticsRange;
  rows: StudentEngagementRow[];
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  summary: {
    totalAccounts: number;
    activeInRange: number;
    inactiveInRange: number;
    previousActiveInRange: number;
    retainedLearners: number;
    retentionPercent: number | null;
  };
  registrationTrend: MetricPoint[];
  filters: {
    applied: { planId: string | null; courseId: string | null; enrollmentStatus: string | null; registeredFrom: string | null; registeredTo: string | null };
    invalidRegistrationRange: boolean;
    plans: Array<{ id: string; name: string }>;
    courses: Array<{ id: string; title: string }>;
  };
  definitions: { label: string; definition: string }[];
}

export interface StudentEngagementOptions {
  page?: number;
  pageSize?: number;
  sort?: string;
  planId?: string;
  courseId?: string;
  enrollmentStatus?: string;
  registeredFrom?: string;
  registeredTo?: string;
}

const SORTS = {
  recent: "recent",
  name: "name",
  enrollments: "enrollments",
  activity: "activity",
} as const;

const ENROLLMENT_STATUSES = new Set<EnrollmentStatus>(["ACTIVE", "COMPLETED", "PAUSED", "CANCELLED"]);

export function parseStudentSort(value: string | undefined): keyof typeof SORTS {
  return value && value in SORTS ? (value as keyof typeof SORTS) : "recent";
}

function endOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

function safeId(value: string | undefined): string | null {
  return value && value.length <= 64 && /^[A-Za-z0-9_-]+$/.test(value) ? value : null;
}

function activityExists(startParam: string, endParam: string): string {
  return `(
    EXISTS (SELECT 1 FROM "student_activities" a WHERE a."userId" = u.id AND a."createdAt" >= ${startParam} AND a."createdAt" <= ${endParam})
    OR EXISTS (SELECT 1 FROM "study_sessions" s WHERE s."userId" = u.id AND s."startedAt" >= ${startParam} AND s."startedAt" <= ${endParam})
    OR EXISTS (SELECT 1 FROM "lesson_progress" lp WHERE lp."userId" = u.id AND lp."lastViewedAt" >= ${startParam} AND lp."lastViewedAt" <= ${endParam})
  )`;
}

interface CohortCount {
  total: bigint | number;
  active: bigint | number;
  previousActive: bigint | number;
  retained: bigint | number;
}

/** DB-side cohort summary for the exact filter set — no user rows loaded. */
async function cohortSummary(
  from: Date,
  to: Date,
  previousFrom: Date,
  previousTo: Date,
  clauses: string[],
  params: unknown[],
): Promise<CohortCount> {
  const rows = await db.$queryRawUnsafe<CohortCount[]>(
    `SELECT COUNT(*)::bigint AS total,
            COUNT(*) FILTER (WHERE ${activityExists("$1", "$2")})::bigint AS active,
            COUNT(*) FILTER (WHERE ${activityExists("$3", "$4")})::bigint AS "previousActive",
            COUNT(*) FILTER (WHERE ${activityExists("$3", "$4")} AND ${activityExists("$1", "$2")})::bigint AS retained
     FROM "users" u
     ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}`,
    from, to, previousFrom, previousTo, ...params,
  );
  return rows[0] ?? { total: 0, active: 0, previousActive: 0, retained: 0 };
}

export async function getStudentEngagement(
  actor: SessionUser,
  range: AnalyticsRange,
  options: StudentEngagementOptions = {},
): Promise<MetricsResult<StudentEngagement>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const { from, to, previousFrom, previousTo } = range;
  const page = parsePositiveInt(String(options.page ?? 1), 1, 1000);
  const pageSize = parsePositiveInt(String(options.pageSize ?? 20), 20, 50);
  const sort = parseStudentSort(options.sort);

  const planId = safeId(options.planId);
  const courseId = safeId(options.courseId);
  const enrollmentStatus = options.enrollmentStatus && ENROLLMENT_STATUSES.has(options.enrollmentStatus as EnrollmentStatus)
    ? options.enrollmentStatus
    : null;
  const parsedRegFrom = parseIsoDate(options.registeredFrom);
  const parsedRegTo = parseIsoDate(options.registeredTo);
  const regFrom = parsedRegFrom ?? null;
  const regTo = parsedRegTo ? endOfUtcDay(parsedRegTo) : null;
  const invalidRegistrationRange = Boolean(
    (options.registeredFrom && !parsedRegFrom) || (options.registeredTo && !parsedRegTo) ||
    (regFrom && regTo && regFrom > regTo),
  );
  const validRegFrom = regFrom && (!regTo || regFrom <= regTo) ? regFrom : null;
  const validRegTo = regTo && (!regFrom || regFrom <= regTo) ? regTo : null;

  const sqlClauses: string[] = [];
  const sqlParams: unknown[] = [];
  const addParam = (value: unknown) => { sqlParams.push(value); return `$${sqlParams.length + 4}`; };
  if (validRegFrom) { sqlClauses.push(`u."createdAt" >= ${addParam(validRegFrom)}`); }
  if (validRegTo) { sqlClauses.push(`u."createdAt" <= ${addParam(validRegTo)}`); }
  if (planId) { sqlClauses.push(`EXISTS (SELECT 1 FROM "subscriptions" sub WHERE sub."userId" = u.id AND sub."planId" = ${addParam(planId)})`); }
  if (courseId || enrollmentStatus) {
    const parts = ["ce.\"userId\" = u.id"];
    if (courseId) parts.push(`ce."courseId" = ${addParam(courseId)}`);
    if (enrollmentStatus) parts.push(`ce.status = ${addParam(enrollmentStatus)}`);
    sqlClauses.push(`EXISTS (SELECT 1 FROM "course_enrollments" ce WHERE ${parts.join(" AND ")})`);
  }

  const trendFrom = validRegFrom ?? from;
  const trendTo = validRegTo ?? to;
  const trendClauses = [`u."createdAt" >= $1`, `u."createdAt" <= $2`];
  const trendParams: unknown[] = [trendFrom, trendTo];
  const addTrend = (value: unknown) => { trendParams.push(value); return `$${trendParams.length}`; };
  if (planId) trendClauses.push(`EXISTS (SELECT 1 FROM "subscriptions" sub WHERE sub."userId" = u.id AND sub."planId" = ${addTrend(planId)})`);
  if (courseId || enrollmentStatus) {
    const parts = ["ce.\"userId\" = u.id"];
    if (courseId) parts.push(`ce."courseId" = ${addTrend(courseId)}`);
    if (enrollmentStatus) parts.push(`ce.status = ${addTrend(enrollmentStatus)}`);
    trendClauses.push(`EXISTS (SELECT 1 FROM "course_enrollments" ce WHERE ${parts.join(" AND ")})`);
  }

  const [total, users, cohort, registrationRows, plans, courses] = await Promise.all([
    db.user.count({
      where: {
        ...(validRegFrom || validRegTo ? { createdAt: { ...(validRegFrom ? { gte: validRegFrom } : {}), ...(validRegTo ? { lte: validRegTo } : {}) } } : {}),
        ...(planId ? { subscriptions: { some: { planId } } } : {}),
        ...(courseId || enrollmentStatus ? {
          courseEnrollments: { some: { ...(courseId ? { courseId } : {}), ...(enrollmentStatus ? { status: enrollmentStatus as EnrollmentStatus } : {}) } },
        } : {}),
      },
    }),
    db.user.findMany({
      where: {
        ...(validRegFrom || validRegTo ? { createdAt: { ...(validRegFrom ? { gte: validRegFrom } : {}), ...(validRegTo ? { lte: validRegTo } : {}) } } : {}),
        ...(planId ? { subscriptions: { some: { planId } } } : {}),
        ...(courseId || enrollmentStatus ? {
          courseEnrollments: { some: { ...(courseId ? { courseId } : {}), ...(enrollmentStatus ? { status: enrollmentStatus as EnrollmentStatus } : {}) } },
        } : {}),
      },
      orderBy: sort === "name" ? [{ name: "asc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, name: true, email: true, status: true, createdAt: true },
    }),
    cohortSummary(from, to, previousFrom, previousTo, sqlClauses, sqlParams),
    db.$queryRawUnsafe<Array<{ day: Date; value: bigint | number }>>(
      `SELECT DATE_TRUNC('day', u."createdAt")::date AS day, COUNT(*)::bigint AS value
       FROM "users" u
       WHERE ${trendClauses.join(" AND ")}
       GROUP BY 1 ORDER BY 1`,
      ...trendParams,
    ),
    db.membershipPlan.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" }, take: 200 }),
    db.course.findMany({ select: { id: true, title: true }, orderBy: { title: "asc" }, take: 200 }),
  ]);

  const summary = {
    totalAccounts: Number(cohort.total),
    activeInRange: Number(cohort.active),
    inactiveInRange: Number(cohort.total) - Number(cohort.active),
    previousActiveInRange: Number(cohort.previousActive),
    retainedLearners: Number(cohort.retained),
    retentionPercent: Number(cohort.previousActive) === 0 ? null : Math.round((Number(cohort.retained) / Number(cohort.previousActive)) * 100),
  };

  const ids = users.map((u) => u.id);
  const stats = ids.length > 0 ? await Promise.all([
    db.courseEnrollment.groupBy({ by: ["userId", "status"], where: { userId: { in: ids } }, _count: { id: true } }),
    db.lessonProgress.groupBy({ by: ["userId"], where: { userId: { in: ids }, status: "COMPLETED", completedAt: { gte: from, lte: to } }, _count: { id: true } }),
    db.studySession.groupBy({ by: ["userId"], where: { userId: { in: ids }, startedAt: { gte: from, lte: to } }, _sum: { durationSeconds: true } }),
    db.quizAttempt.groupBy({
      by: ["userId", "passed"],
      where: { userId: { in: ids }, submittedAt: { gte: from, lte: to } },
      _count: { id: true, scorePercent: true },
      _sum: { scorePercent: true },
    }),
    db.studentActivity.groupBy({ by: ["userId"], where: { userId: { in: ids }, createdAt: { gte: from, lte: to } }, _max: { createdAt: true } }),
  ]) : null;
  const [enrollmentRows, lessonRows, studyRows, quizRows, activityRows] = stats ?? [[], [], [], [], []];

  const enrollMap = new Map<string, { all: number; completed: number }>();
  for (const row of enrollmentRows) {
    const entry = enrollMap.get(row.userId) ?? { all: 0, completed: 0 };
    entry.all += row._count.id;
    if (row.status === "COMPLETED") entry.completed += row._count.id;
    enrollMap.set(row.userId, entry);
  }
  const lessonMap = new Map(lessonRows.map((r) => [r.userId, r._count.id]));
  const studyMap = new Map(studyRows.map((r) => [r.userId, r._sum.durationSeconds ?? 0]));
  const quizMap = new Map<string, { attempts: number; passed: number; scoreSum: number; scoreCount: number }>();
  for (const row of quizRows) {
    const entry = quizMap.get(row.userId) ?? { attempts: 0, passed: 0, scoreSum: 0, scoreCount: 0 };
    entry.attempts += row._count.id;
    if (row.passed === true) entry.passed += row._count.id;
    entry.scoreSum += row._sum.scorePercent ?? 0;
    entry.scoreCount += row._count.scorePercent;
    quizMap.set(row.userId, entry);
  }
  const activityMap = new Map(activityRows.map((r) => [r.userId, r._max.createdAt]));

  const rows: StudentEngagementRow[] = users.map((user) => {
    const quiz = quizMap.get(user.id);
    const lastActivityAt = activityMap.get(user.id) ?? null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      createdAt: user.createdAt,
      enrollments: enrollMap.get(user.id)?.all ?? 0,
      completedEnrollments: enrollMap.get(user.id)?.completed ?? 0,
      lessonCompletionsInRange: lessonMap.get(user.id) ?? 0,
      studySecondsInRange: studyMap.get(user.id) ?? 0,
      quizAttemptsInRange: quiz?.attempts ?? 0,
      quizPassedInRange: quiz?.passed ?? 0,
      quizAverageScorePercent: quiz && quiz.scoreCount > 0 ? Math.round(quiz.scoreSum / quiz.scoreCount) : null,
      lastActivityAt,
      activeInRange: Boolean(lastActivityAt) || (lessonMap.get(user.id) ?? 0) > 0 || (studyMap.get(user.id) ?? 0) > 0 || (quiz?.attempts ?? 0) > 0,
    };
  });

  if (sort === "enrollments") rows.sort((a, b) => b.enrollments - a.enrollments);
  else if (sort === "activity") rows.sort((a, b) => (b.lessonCompletionsInRange + b.quizAttemptsInRange + b.studySecondsInRange / 60) - (a.lessonCompletionsInRange + a.quizAttemptsInRange + a.studySecondsInRange / 60));

  return {
    ok: true,
    data: {
      range,
      rows,
      total,
      page,
      pageSize,
      sort,
      summary,
      registrationTrend: fillDailyPoints(trendFrom, trendTo, toMap(registrationRows)),
      filters: {
        applied: {
          planId,
          courseId,
          enrollmentStatus,
          registeredFrom: validRegFrom ? validRegFrom.toISOString().slice(0, 10) : null,
          registeredTo: validRegTo ? validRegTo.toISOString().slice(0, 10) : null,
        },
        invalidRegistrationRange,
        plans,
        courses,
      },
      definitions: studentDefinitions,
    },
  };
}

export const studentDefinitions = [
  { label: "Active / inactive learner", definition: "Active = at least one recorded learning activity in the selected period (student activity, study session, lesson progress, or submitted quiz attempt). Inactive = filtered account with none of those events in the period." },
  { label: "Retention", definition: "Filtered accounts active in both the previous equal-length period and the selected period, divided by filtered accounts active in the previous period. Null when there were no previous active learners." },
  { label: "Enrollments", definition: "All-time CourseEnrollment records for the account; completed enrollments is the subset with status COMPLETED." },
  { label: "Lesson completions in range", definition: "LessonProgress records with status COMPLETED and completedAt in the selected period." },
  { label: "Study time in range", definition: "Sum of server-validated StudySession.durationSeconds in the selected period." },
  { label: "Quiz performance in range", definition: "QuizAttempt records with submittedAt in the selected period; average score is the mean of non-null scorePercent values." },
  { label: "Last activity", definition: "Most recent StudentActivity.createdAt in the selected period; blank means no recorded activity in that period." },
  { label: "Privacy", definition: "This admin-only table contains no payment, password, token or trading-data fields; CSV exports partially mask student email addresses." },
];
