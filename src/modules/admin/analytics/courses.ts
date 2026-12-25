import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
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
  lessonCompletionsInRange: number;
  quizAttemptsInRange: number;
  quizPassedInRange: number;
  studySecondsInRange: number;
  completionRatePercent: number | null;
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

const SORTS = {
  enrollments: { enrollments: "desc" },
  title: { title: "asc" },
  completions: { completions: "desc" },
  activity: { activity: "desc" },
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

export async function getCoursePerformance(
  actor: SessionUser,
  range: AnalyticsRange,
  options: { page?: number; pageSize?: number; sort?: string },
): Promise<MetricsResult<CoursePerformance>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const { from, to } = range;
  const page = parsePositiveInt(String(options.page ?? 1), 1, 1000);
  const pageSize = parsePositiveInt(String(options.pageSize ?? 20), 20, 100);
  const sort = parseCourseSort(options.sort);

  const [total, courses] = await Promise.all([
    db.course.count(),
    db.course.findMany({
      orderBy: sort === "title" ? { title: "asc" } : { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        _count: { select: { enrollments: true } },
      },
    }),
  ]);

  if (courses.length === 0) {
    return {
      ok: true,
      data: {
        range,
        rows: [],
        total,
        page,
        pageSize,
        sort,
        definitions: courseDefinitions,
      },
    };
  }

  const ids = courses.map((c) => c.id);
  const [enrollmentsInRange, completedInRange, activeByCourse, lessonCompletions, quizAttempts] = await Promise.all([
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
  ]);

  const lessonCourseIds = await db.lesson.findMany({
    where: { courseId: { in: ids } },
    select: { id: true, courseId: true, quiz: { select: { id: true } } },
  });
  const lessonToCourse = new Map(lessonCourseIds.map((l) => [l.id, l.courseId]));
  const quizToCourse = new Map<string, string>();
  for (const lesson of lessonCourseIds) {
    if (lesson.quiz) quizToCourse.set(lesson.quiz.id, lesson.courseId);
  }

  const countBy = <K extends string>(rows: { key: K; count: number }[]): Map<K, number> => {
    const map = new Map<K, number>();
    for (const row of rows) map.set(row.key, (map.get(row.key) ?? 0) + row.count);
    return map;
  };

  const enrollMap = countBy(enrollmentsInRange.map((r) => ({ key: r.courseId, count: r._count.id })));
  const completeMap = countBy(completedInRange.map((r) => ({ key: r.courseId, count: r._count.id })));
  const allCompleteMap = countBy(
    activeByCourse.filter((r) => r.status === "COMPLETED").map((r) => ({ key: r.courseId, count: r._count.id })),
  );
  const allActiveMap = countBy(
    activeByCourse.filter((r) => r.status === "ACTIVE").map((r) => ({ key: r.courseId, count: r._count.id })),
  );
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

  let rows: CoursePerformanceRow[] = courses.map((course) => {
    const totalEnrollments = course._count.enrollments;
    const completedEnrollments = allCompleteMap.get(course.id) ?? 0;
    return {
      id: course.id,
      title: course.title,
      slug: course.slug,
      status: course.status,
      totalEnrollments,
      enrollmentsInRange: enrollMap.get(course.id) ?? 0,
      completionsInRange: completeMap.get(course.id) ?? 0,
      completedEnrollments,
      activeEnrollments: allActiveMap.get(course.id) ?? 0,
      lessonCompletionsInRange: lessonMap.get(course.id) ?? 0,
      quizAttemptsInRange: quizTotal.get(course.id) ?? 0,
      quizPassedInRange: quizPassed.get(course.id) ?? 0,
      studySecondsInRange: 0,
      completionRatePercent: totalEnrollments === 0 ? null : Math.round((completedEnrollments / totalEnrollments) * 100),
    };
  });

  // Bounded study-time aggregation for the visible course page only.
  const studyRows = await db.studySession.groupBy({
    by: ["relatedCourseId"],
    where: {
      relatedCourseId: { in: ids, not: null },
      startedAt: { gte: from, lte: to },
    },
    _sum: { durationSeconds: true },
  });
  const studyMap = new Map(studyRows.map((r) => [r.relatedCourseId, r._sum.durationSeconds ?? 0]));
  rows = rows.map((row) => ({ ...row, studySecondsInRange: studyMap.get(row.id) ?? 0 }));

  if (sort === "enrollments") rows.sort((a, b) => b.enrollmentsInRange - a.enrollmentsInRange || b.totalEnrollments - a.totalEnrollments);
  else if (sort === "completions") rows.sort((a, b) => b.completionsInRange - a.completionsInRange || b.completedEnrollments - a.completedEnrollments);
  else if (sort === "activity") rows.sort((a, b) => b.lessonCompletionsInRange + b.quizAttemptsInRange - (a.lessonCompletionsInRange + a.quizAttemptsInRange));

  return { ok: true, data: { range, rows, total, page, pageSize, sort, definitions: courseDefinitions } };
}

export const courseDefinitions = [
  { label: "Enrollments in range", definition: "CourseEnrollment records created in the selected period (all statuses)." },
  { label: "Completions in range", definition: "CourseEnrollment records marked COMPLETED with completedAt in the selected period." },
  { label: "Completion rate", definition: "All-time COMPLETED enrollments divided by all-time enrollments for the course." },
  { label: "Lesson completions", definition: "LessonProgress records with status COMPLETED and completedAt in the selected period, attributed to the lesson's course." },
  { label: "Quiz attempts", definition: "Submitted QuizAttempt records in the selected period, attributed through the quiz's lesson." },
  { label: "Study time", definition: "Sum of server-validated StudySession.durationSeconds in the selected period where relatedCourseId matches the course." },
];
