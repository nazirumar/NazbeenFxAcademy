import "server-only";
import { db } from "@/lib/db";
import { dailyStudySeconds } from "@/modules/study/service";

/**
 * Dashboard overview aggregation — every number comes from the student's own
 * records. Empty states are shown when there is no data; nothing is invented.
 */

export interface LearningOverview {
  enrolled: number;
  inProgress: number;
  completed: number;
  lessonsCompleted: number;
  studySeconds7d: number;
  activeGoals: number;
  completedGoals: number;
}

export async function getLearningOverview(userId: string): Promise<LearningOverview> {
  const [enrolled, completed, lessonsCompleted, studyAgg, goals] = await Promise.all([
    db.courseEnrollment.count({ where: { userId, status: { in: ["ACTIVE", "PAUSED"] } } }),
    db.courseEnrollment.count({ where: { userId, status: "COMPLETED" } }),
    db.lessonProgress.count({ where: { userId, status: "COMPLETED" } }),
    db.studySession.aggregate({
      where: { userId, startedAt: { gte: sevenDaysAgo() } },
      _sum: { durationSeconds: true },
    }),
    db.learningGoal.findMany({
      where: { userId },
      select: { status: true },
    }),
  ]);

  return {
    enrolled,
    inProgress: enrolled,
    completed,
    lessonsCompleted,
    studySeconds7d: studyAgg._sum.durationSeconds ?? 0,
    activeGoals: goals.filter((g) => g.status === "ACTIVE").length,
    completedGoals: goals.filter((g) => g.status === "COMPLETED").length,
  };
}

/** Most recent active enrollment — powers "Continue learning". */
export async function getContinueLearning(userId: string) {
  const enrollment = await db.courseEnrollment.findFirst({
    where: { userId, status: { in: ["ACTIVE", "PAUSED"] } },
    orderBy: [{ lastActivityAt: { sort: "desc", nulls: "last" } }, { enrolledAt: "desc" }],
    select: { courseId: true, progress: true, lastActivityAt: true, lastLessonId: true, course: { select: { slug: true, title: true } } },
  });
  return enrollment;
}

export async function getRecentActivity(userId: string, take = 6) {
  return db.studentActivity.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, activityType: true, description: true, createdAt: true },
  });
}

export async function getActiveGoalsWithProgress(userId: string) {
  const [goals, todaySeconds] = await Promise.all([
    db.learningGoal.findMany({
      where: { userId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    getTodayStudySeconds(userId),
  ]);
  return { goals, todaySeconds };
}

export async function getWeeklyStudySeries(userId: string) {
  return dailyStudySeconds(userId, 7);
}

export async function getTodayStudySeconds(userId: string): Promise<number> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const agg = await db.studySession.aggregate({
    where: { userId, startedAt: { gte: start } },
    _sum: { durationSeconds: true },
  });
  return agg._sum.durationSeconds ?? 0;
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function getNotificationsPage(userId: string, page = 1, perPage = 15) {
  const safePage = Math.max(1, page);
  const [items, total, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * perPage,
      take: perPage,
    }),
    db.notification.count({ where: { userId } }),
    db.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, total, unreadCount, page: safePage, perPage, totalPages: Math.max(1, Math.ceil(total / perPage)) };
}

/** Student's enrollments with course cards (My Learning). */
export async function getEnrollments(userId: string, query?: { q?: string; status?: string; sort?: string }) {
  const STATUSES = ["ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"] as const;
  const status = STATUSES.includes(query?.status as (typeof STATUSES)[number])
    ? (query?.status as (typeof STATUSES)[number])
    : undefined;
  const where = {
    userId,
    ...(status ? { status } : {}),
  };
  const orderBy =
    query?.sort === "progress"
      ? [{ progress: "desc" as const }, { enrolledAt: "desc" as const }]
      : [{ lastActivityAt: { sort: "desc" as const, nulls: "last" as const } }, { enrolledAt: "desc" as const }];

  const enrollments = await db.courseEnrollment.findMany({
    where,
    orderBy,
    select: {
      id: true,
      courseId: true,
      status: true,
      progress: true,
      enrolledAt: true,
      completedAt: true,
      lastActivityAt: true,
      lastLessonId: true,
      course: {
        select: {
          id: true,
          slug: true,
          title: true,
          shortDescription: true,
          difficulty: true,
          access: true,
          estimatedDurationHours: true,
          isSample: true,
          category: { select: { name: true } },
        },
      },
    },
  });

  if (!query?.q) return enrollments;
  const needle = query.q.toLowerCase();
  return enrollments.filter((e) => e.course.title.toLowerCase().includes(needle));
}
function sevenDaysAgo(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - 6);
  return d;
}
