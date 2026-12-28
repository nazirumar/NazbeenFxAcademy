import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
import { dailyCounts, fillDailyPoints, toMap, type MetricPoint } from "./queries";
import type { MetricsResult } from "./overview";

export interface CoursePerformanceRow {
  id: string;
  title: string;
  slug: string;
  status: string;
  totalEnrollments: number;
  enrollmentsInRange: number;
  completionsInRange: number;
  completedEnrollments: number;
  activeEnrollments: number;
  publishedLessons: number;
  averageProgressPercent: number | null;
  completionRatePercent: number | null;
  lessonCompletionsInRange: number;
  quizAttemptsInRange: number;
  quizPassedInRange: number;
  studySecondsInRange: number;
}

export interface CoursePerformance {
  range: AnalyticsRange;
  rows: CoursePerformanceRow[];
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  definitions: { label: string; definition: string }[];
}

export interface CourseAnalyticsDetail {
  range: AnalyticsRange;
  course: { id: string; title: string; slug: string; status: string };
  metrics: CoursePerformanceRow;
  dailyEnrollments: MetricPoint[];
  dailyCompletions: MetricPoint[];
  dailyLessonCompletions: MetricPoint[];
  definitions: { label: string; definition: string }[];
}

const SORTS = {
  enrollments: "enrollments",
  title: "title",
  completions: "completions",
  activity: "activity",
} as const;

export type CourseSortKey = keyof typeof SORTS;

export function parseCourseSort(value: string | undefined): CourseSortKey {
  return value && value in SORTS ? (value as CourseSortKey) : "enrollments";
}

export function parsePositiveInt(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

/** Whitelisted ORDER BY expressions for DB-side sorting across all courses. */
const ORDER_SQL: Record<Exclude<CourseSortKey, "title">, string> = {
  enrollments: `COALESCE(e.value, 0) DESC, c."title" ASC, c.id ASC`,
  completions: `COALESCE(k.value, 0) DESC, c."title" ASC, c.id ASC`,
  activity: `(COALESCE(l.value, 0) + COALESCE(q.value, 0)) DESC, c."title" ASC, c.id ASC`,
};

/**
 * Returns the page's course IDs ordered entirely in PostgreSQL from
 * range-filtered aggregates — no full course/enrollment/event tables in memory.
 */
async function orderedCourseIds(
  range: AnalyticsRange,
  page: number,
  pageSize: number,
  sort: CourseSortKey,
): Promise<string[]> {
  const { from, to } = range;
  if (sort === "title") {
    const rows = await db.course.findMany({
      orderBy: [{ title: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  const rows = await db.$queryRawUnsafe<Array<{ id: string }>>(
    `WITH enroll AS (
       SELECT "courseId", COUNT(*)::bigint AS value FROM "course_enrollments"
       WHERE "enrolledAt" >= $1 AND "enrolledAt" <= $2 GROUP BY "courseId"
     ),
     completions AS (
       SELECT "courseId", COUNT(*)::bigint AS value FROM "course_enrollments"
       WHERE status = 'COMPLETED' AND "completedAt" >= $1 AND "completedAt" <= $2 GROUP BY "courseId"
     ),
     lesson_activity AS (
       SELECT l."courseId" AS "courseId", COUNT(*)::bigint AS value
       FROM "lesson_progress" lp JOIN "lessons" l ON l.id = lp."lessonId"
       WHERE lp.status = 'COMPLETED' AND lp."completedAt" >= $1 AND lp."completedAt" <= $2
       GROUP BY l."courseId"
     ),
     quiz_activity AS (
       SELECT q."courseId" AS "courseId", COUNT(*)::bigint AS value
       FROM "quiz_attempts" qa JOIN "quizzes" q ON q.id = qa."quizId"
       WHERE qa."submittedAt" >= $1 AND qa."submittedAt" <= $2
       GROUP BY q."courseId"
     )
     SELECT c.id FROM "courses" c
     LEFT JOIN enroll e ON e."courseId" = c.id
     LEFT JOIN completions k ON k."courseId" = c.id
     LEFT JOIN lesson_activity l ON l."courseId" = c.id
     LEFT JOIN quiz_activity q ON q."courseId" = c.id
     ORDER BY ${ORDER_SQL[sort]}
     LIMIT $3 OFFSET $4`,
    from,
    to,
    pageSize,
    (page - 1) * pageSize,
  );
  return rows.map((row) => row.id);
}

type CourseMetricMap = Map<string, CoursePerformanceRow>;

/** Computes all metrics for a bounded set of course IDs using DB-side aggregates. */
async function courseMetricsForIds(ids: string[], range: AnalyticsRange): Promise<CourseMetricMap> {
  const { from, to } = range;
  if (ids.length === 0) return new Map();

  const [courses, enrollmentsInRange, completedInRange, activeByCourse, lessonCompletions, quizAttempts, lessons, publishedLessons, studyRows, completedPairs] = await Promise.all([
    db.course.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true, slug: true, status: true, _count: { select: { enrollments: true } } },
    }),
    db.courseEnrollment.groupBy({
      by: ["courseId"],
      where: { courseId: { in: ids }, enrolledAt: { gte: from, lte: to } },
      _count: { id: true },
    }),
    db.courseEnrollment.groupBy({
      by: ["courseId"],
      where: { courseId: { in: ids }, status: "COMPLETED", completedAt: { gte: from, lte: to } },
      _count: { id: true },
    }),
    db.courseEnrollment.groupBy({
      by: ["courseId", "status"],
      where: { courseId: { in: ids } },
      _count: { id: true },
    }),
    db.lessonProgress.groupBy({
      by: ["lessonId"],
      where: { status: "COMPLETED", completedAt: { gte: from, lte: to }, lesson: { courseId: { in: ids } } },
      _count: { id: true },
    }),
    db.quizAttempt.groupBy({
      by: ["quizId", "passed"],
      where: { submittedAt: { gte: from, lte: to }, quiz: { courseId: { in: ids } } },
      _count: { id: true },
    }),
    db.lesson.findMany({
      where: { courseId: { in: ids } },
      select: { id: true, courseId: true, status: true, quiz: { select: { id: true } } },
    }),
    db.lesson.groupBy({
      by: ["courseId"],
      where: { courseId: { in: ids }, status: "PUBLISHED" },
      _count: { id: true },
    }),
    db.studySession.groupBy({
      by: ["relatedCourseId"],
      where: { relatedCourseId: { in: ids, not: null }, startedAt: { gte: from, lte: to } },
      _sum: { durationSeconds: true },
    }),
    // Distinct completed (student, lesson) pairs per course — DB-side, no row loading.
    db.$queryRawUnsafe<Array<{ courseId: string; value: bigint | number }>>(
      `SELECT l."courseId" AS "courseId", COUNT(DISTINCT (lp."userId" || ':' || lp."lessonId"))::bigint AS value
       FROM "lesson_progress" lp JOIN "lessons" l ON l.id = lp."lessonId"
       WHERE lp.status = 'COMPLETED' AND l.status = 'PUBLISHED' AND l."courseId" IN (${ids.map((_, i) => `$${i + 1}`).join(", ")})
       GROUP BY l."courseId"`,
      ...ids,
    ),
  ]);

  const lessonToCourse = new Map(lessons.map((l) => [l.id, l.courseId]));
  const quizToCourse = new Map<string, string>();
  for (const lesson of lessons) {
    if (lesson.quiz) quizToCourse.set(lesson.quiz.id, lesson.courseId);
  }
  const countBy = <K extends string>(rows: Array<{ key: K; count: number }>): Map<K, number> => {
    const map = new Map<K, number>();
    for (const row of rows) map.set(row.key, (map.get(row.key) ?? 0) + row.count);
    return map;
  };
  const enrollMap = countBy(enrollmentsInRange.map((r) => ({ key: r.courseId, count: r._count.id })));
  const completeMap = countBy(completedInRange.map((r) => ({ key: r.courseId, count: r._count.id })));
  const allCompleteMap = countBy(activeByCourse.filter((r) => r.status === "COMPLETED").map((r) => ({ key: r.courseId, count: r._count.id })));
  const allActiveMap = countBy(activeByCourse.filter((r) => r.status === "ACTIVE").map((r) => ({ key: r.courseId, count: r._count.id })));
  const publishedLessonMap = new Map(publishedLessons.map((r) => [r.courseId, r._count.id]));
  const completedPairMap = new Map(completedPairs.map((r) => [r.courseId, Number(r.value)]));
  const studyMap = new Map(studyRows.map((r) => [r.relatedCourseId, r._sum.durationSeconds ?? 0]));

  const lessonMap = new Map<string, number>();
  for (const row of lessonCompletions) {
    const courseId = lessonToCourse.get(row.lessonId);
    if (courseId) lessonMap.set(courseId, (lessonMap.get(courseId) ?? 0) + row._count.id);
  }
  const quizTotal = new Map<string, number>();
  const quizPassed = new Map<string, number>();
  for (const row of quizAttempts) {
    const courseId = quizToCourse.get(row.quizId);
    if (!courseId) continue;
    quizTotal.set(courseId, (quizTotal.get(courseId) ?? 0) + row._count.id);
    if (row.passed === true) quizPassed.set(courseId, (quizPassed.get(courseId) ?? 0) + row._count.id);
  }

  const metrics = new Map<string, CoursePerformanceRow>();
  for (const course of courses) {
    const totalEnrollments = course._count.enrollments;
    const completedEnrollments = allCompleteMap.get(course.id) ?? 0;
    const publishedLessonsCount = publishedLessonMap.get(course.id) ?? 0;
    const denominator = totalEnrollments * publishedLessonsCount;
    metrics.set(course.id, {
      id: course.id,
      title: course.title,
      slug: course.slug,
      status: course.status,
      totalEnrollments,
      enrollmentsInRange: enrollMap.get(course.id) ?? 0,
      completionsInRange: completeMap.get(course.id) ?? 0,
      completedEnrollments,
      activeEnrollments: allActiveMap.get(course.id) ?? 0,
      publishedLessons: publishedLessonsCount,
      averageProgressPercent: denominator === 0 ? null : Math.min(100, Math.round(((completedPairMap.get(course.id) ?? 0) / denominator) * 100)),
      completionRatePercent: totalEnrollments === 0 ? null : Math.round((completedEnrollments / totalEnrollments) * 100),
      lessonCompletionsInRange: lessonMap.get(course.id) ?? 0,
      quizAttemptsInRange: quizTotal.get(course.id) ?? 0,
      quizPassedInRange: quizPassed.get(course.id) ?? 0,
      studySecondsInRange: studyMap.get(course.id) ?? 0,
    });
  }
  return metrics;
}

export async function getCoursePerformance(
  actor: SessionUser,
  range: AnalyticsRange,
  options: { page?: number; pageSize?: number; sort?: string },
): Promise<MetricsResult<CoursePerformance>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const page = parsePositiveInt(String(options.page ?? 1), 1, 1000);
  const pageSize = parsePositiveInt(String(options.pageSize ?? 20), 20, 100);
  const sort = parseCourseSort(options.sort);
  const total = await db.course.count();
  const ids = await orderedCourseIds(range, page, pageSize, sort);
  const metrics = await courseMetricsForIds(ids, range);
  // Preserve the DB-chosen order; orderedCourseIds already applied pagination.
  const rows = ids.map((id) => metrics.get(id)).filter((row): row is CoursePerformanceRow => Boolean(row));
  return { ok: true, data: { range, rows, total, page, pageSize, sort, definitions: courseDefinitions } };
}

export async function getCourseDetail(
  actor: SessionUser,
  courseId: string,
  range: AnalyticsRange,
): Promise<MetricsResult<CourseAnalyticsDetail>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  if (!courseId || courseId.length > 64) return { ok: false, code: "VALIDATION", message: "Invalid course ID." };
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true, slug: true, status: true },
  });
  if (!course) return { ok: false, code: "VALIDATION", message: "Course not found." };

  const { from, to } = range;
  const [metricsMap, enrollBuckets, completionRows, lessonRows] = await Promise.all([
    courseMetricsForIds([courseId], range),
    dailyCounts("course_enrollments", from, to, { courseId }),
    db.$queryRawUnsafe<Array<{ day: Date; value: bigint | number }>>(
      `SELECT DATE_TRUNC('day', "completedAt")::date AS day, COUNT(*)::bigint AS value
       FROM "course_enrollments"
       WHERE "courseId" = $3 AND status = 'COMPLETED' AND "completedAt" >= $1 AND "completedAt" <= $2
       GROUP BY 1 ORDER BY 1`,
      from, to, courseId,
    ),
    db.$queryRawUnsafe<Array<{ day: Date; value: bigint | number }>>(
      `SELECT DATE_TRUNC('day', lp."completedAt")::date AS day, COUNT(*)::bigint AS value
       FROM "lesson_progress" lp JOIN "lessons" l ON l.id = lp."lessonId"
       WHERE l."courseId" = $3 AND lp.status = 'COMPLETED' AND lp."completedAt" >= $1 AND lp."completedAt" <= $2
       GROUP BY 1 ORDER BY 1`,
      from, to, courseId,
    ),
  ]);
  const metrics = metricsMap.get(courseId);
  if (!metrics) return { ok: false, code: "VALIDATION", message: "Course metrics unavailable." };

  return {
    ok: true,
    data: {
      range,
      course,
      metrics,
      dailyEnrollments: fillDailyPoints(from, to, enrollBuckets),
      dailyCompletions: fillDailyPoints(from, to, toMap(completionRows)),
      dailyLessonCompletions: fillDailyPoints(from, to, toMap(lessonRows)),
      definitions: courseDefinitions,
    },
  };
}

export const courseDefinitions = [
  { label: "Enrollments in range", definition: "CourseEnrollment records created in the selected period (all statuses)." },
  { label: "Completions in range", definition: "CourseEnrollment records marked COMPLETED with completedAt in the selected period." },
  { label: "Completion rate", definition: "All-time COMPLETED enrollments divided by all-time enrollments for the course." },
  { label: "Average learning progress", definition: "Distinct completed (student, lesson) pairs divided by (all-time enrollments × published lessons in the course), capped at 100%. Null when there are no enrollments or no published lessons." },
  { label: "Lesson completions", definition: "LessonProgress records with status COMPLETED and completedAt in the selected period, attributed to the lesson's course." },
  { label: "Quiz attempts", definition: "Submitted QuizAttempt records in the selected period, attributed through the quiz's lesson." },
  { label: "Study time", definition: "Sum of server-validated StudySession.durationSeconds in the selected period where relatedCourseId matches the course." },
  { label: "Sorting", definition: "All sorts (enrollments, completions, activity, title) are applied in PostgreSQL across all courses before pagination." },
];
