import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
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
  lastActivityAt: Date | null;
}

export interface StudentEngagement {
  range: AnalyticsRange;
  rows: StudentEngagementRow[];
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  definitions: { label: string; definition: string }[];
}

const SORTS = {
  recent: "recent",
  name: "name",
  enrollments: "enrollments",
  activity: "activity",
} as const;

export function parseStudentSort(value: string | undefined): keyof typeof SORTS {
  return value && value in SORTS ? (value as keyof typeof SORTS) : "recent";
}

export async function getStudentEngagement(
  actor: SessionUser,
  range: AnalyticsRange,
  options: { page?: number; pageSize?: number; sort?: string },
): Promise<MetricsResult<StudentEngagement>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  const { from, to } = range;
  const page = parsePositiveInt(String(options.page ?? 1), 1, 1000);
  const pageSize = parsePositiveInt(String(options.pageSize ?? 20), 20, 50);
  const sort = parseStudentSort(options.sort);

  const [total, users] = await Promise.all([
    db.user.count(),
    db.user.findMany({
      orderBy: sort === "name" ? { name: "asc" } : { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, name: true, email: true, status: true, createdAt: true },
    }),
  ]);

  if (users.length === 0) {
    return { ok: true, data: { range, rows: [], total, page, pageSize, sort, definitions: studentDefinitions } };
  }

  const ids = users.map((u) => u.id);
  const [enrollmentRows, lessonRows, studyRows, quizRows, activityRows] = await Promise.all([
    db.courseEnrollment.groupBy({
      by: ["userId", "status"],
      where: { userId: { in: ids } },
      _count: { id: true },
    }),
    db.lessonProgress.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, status: "COMPLETED", completedAt: { gte: from, lte: to } },
      _count: { id: true },
    }),
    db.studySession.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, startedAt: { gte: from, lte: to } },
      _sum: { durationSeconds: true },
    }),
    db.quizAttempt.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, submittedAt: { gte: from, lte: to } },
      _count: { id: true },
    }),
    db.studentActivity.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, createdAt: { gte: from, lte: to } },
      _max: { createdAt: true },
    }),
  ]);

  const enrollMap = new Map<string, { all: number; completed: number }>();
  for (const row of enrollmentRows) {
    const entry = enrollMap.get(row.userId) ?? { all: 0, completed: 0 };
    entry.all += row._count.id;
    if (row.status === "COMPLETED") entry.completed += row._count.id;
    enrollMap.set(row.userId, entry);
  }
  const lessonMap = new Map(lessonRows.map((r) => [r.userId, r._count.id]));
  const studyMap = new Map(studyRows.map((r) => [r.userId, r._sum.durationSeconds ?? 0]));
  const quizMap = new Map(quizRows.map((r) => [r.userId, r._count.id]));
  const activityMap = new Map(activityRows.map((r) => [r.userId, r._max.createdAt]));

  const rows: StudentEngagementRow[] = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
    createdAt: user.createdAt,
    enrollments: enrollMap.get(user.id)?.all ?? 0,
    completedEnrollments: enrollMap.get(user.id)?.completed ?? 0,
    lessonCompletionsInRange: lessonMap.get(user.id) ?? 0,
    studySecondsInRange: studyMap.get(user.id) ?? 0,
    quizAttemptsInRange: quizMap.get(user.id) ?? 0,
    lastActivityAt: activityMap.get(user.id) ?? null,
  }));

  if (sort === "enrollments") rows.sort((a, b) => b.enrollments - a.enrollments);
  else if (sort === "activity") rows.sort((a, b) => (b.lessonCompletionsInRange + b.quizAttemptsInRange + b.studySecondsInRange / 60) - (a.lessonCompletionsInRange + a.quizAttemptsInRange + a.studySecondsInRange / 60));

  return { ok: true, data: { range, rows, total, page, pageSize, sort, definitions: studentDefinitions } };
}

export const studentDefinitions = [
  { label: "Enrollments", definition: "All-time CourseEnrollment records for the account; completed enrollments is the subset with status COMPLETED." },
  { label: "Lesson completions in range", definition: "LessonProgress records with status COMPLETED and completedAt in the selected period." },
  { label: "Study time in range", definition: "Sum of server-validated StudySession.durationSeconds in the selected period." },
  { label: "Quiz attempts in range", definition: "Submitted QuizAttempt records in the selected period." },
  { label: "Last activity", definition: "Most recent StudentActivity.createdAt in the selected period; blank means no recorded activity in that period." },
  { label: "Privacy", definition: "This admin-only table contains no payment, password, token or trading-data fields." },
];
