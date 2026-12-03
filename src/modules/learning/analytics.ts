import "server-only";
import { db } from "@/lib/db";
import { xpTotals, xpEarnedSince } from "@/modules/learning/xp";
import { getStudyCalendar } from "@/modules/learning/streaks";
import { listStudentSkills } from "@/modules/learning/skills";
import { listTypedGoals } from "@/modules/learning/goals";
import { achievementGallery } from "@/modules/learning/achievements";
import { getPathProgress } from "@/modules/learning/paths";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 12 learning analytics — every number is computed from source records
 * (LessonProgress, QuizAttempt, CourseEnrollment, StudySession, StudentActivity,
 * XP ledger, achievements, skills, goals). Dates are bucketed with the
 * student's timezone where relevant. Learning analytics NEVER infer trading
 * performance; empty states are honest zeros for new students.
 */

export interface LearningAnalytics {
  courses: { enrolled: number; inProgress: number; completed: number; completionPercent: number };
  lessonsCompleted: number;
  lessonsStarted: number;
  quizAttempts: number;
  quizPasses: number;
  quizPassRate: number;
  averageScore: number | null;
  studyTimeMinutes: number;
  studyTimeLast30: number;
  weeklyActivity: { label: string; lessons: number; quizzes: number; minutes: number }[];
  monthlyActivity: { label: string; lessons: number; minutes: number }[];
  streak: { currentStreak: number; longestStreak: number; timezone: string; daysThisMonth: number };
  xp: { total: number; last30: number; byType: { eventType: string; points: number; count: number }[] };
  achievements: { earnedCount: number; totalPublished: number };
  skills: { category: string; demonstrated: number; active: number; total: number }[];
  goals: { active: number; completed: number };
  paths: { enrolled: number; completed: number; percent: number };
}

function startOfDayUtc(date: Date): Date {
  const copy = new Date(date);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
}

export async function getLearningAnalytics(actor: SessionUser, now: Date = new Date()): Promise<LearningAnalytics> {
  const userId = actor.id;
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);
  const week1Start = startOfDayUtc(new Date(now.getTime() - 7 * 86_400_000));
  const week2Start = startOfDayUtc(new Date(now.getTime() - 14 * 86_400_000));
  const week3Start = startOfDayUtc(new Date(now.getTime() - 21 * 86_400_000));
  const week4Start = startOfDayUtc(new Date(now.getTime() - 28 * 86_400_000));
  const month1Start = startOfDayUtc(new Date(now.getTime() - 30 * 86_400_000));
  const month2Start = startOfDayUtc(new Date(now.getTime() - 60 * 86_400_000));
  const month3Start = startOfDayUtc(new Date(now.getTime() - 90 * 86_400_000));

  const [
    enrollments,
    lessonProgressRows,
    quizAggregate,
    quizAttempts,
    studyAll,
    studyLast30,
    lessonEvents,
    quizEvents,
    studyEvents30,
    lessonEvents90,
    studyEvents90,
    streak,
    xp,
    xp30,
    gallery,
    skills,
    goals,
    pathEnrollments,
  ] = await Promise.all([
    db.courseEnrollment.findMany({ where: { userId }, select: { status: true, progress: true }, take: 500 }),
    db.lessonProgress.findMany({ where: { userId }, select: { status: true }, take: 2000 }),
    db.quizAttempt.aggregate({ where: { userId, passed: true }, _count: { id: true }, _avg: { scorePercent: true } }),
    db.quizAttempt.findMany({ where: { userId, status: "SUBMITTED" }, select: { passed: true, scorePercent: true }, take: 1000 }),
    db.studySession.aggregate({ where: { userId }, _sum: { durationSeconds: true } }),
    db.studySession.aggregate({ where: { userId, startedAt: { gte: monthAgo } }, _sum: { durationSeconds: true } }),
    db.studentActivity.findMany({ where: { userId, activityType: "LESSON_COMPLETED", createdAt: { gte: week4Start } }, select: { createdAt: true }, take: 2000 }),
    db.quizAttempt.findMany({ where: { userId, passed: true, submittedAt: { gte: week4Start } }, select: { submittedAt: true }, take: 2000 }),
    db.studySession.findMany({ where: { userId, startedAt: { gte: week4Start } }, select: { startedAt: true, durationSeconds: true }, take: 2000 }),
    db.studentActivity.findMany({ where: { userId, activityType: "LESSON_COMPLETED", createdAt: { gte: month3Start } }, select: { createdAt: true }, take: 5000 }),
    db.studySession.findMany({ where: { userId, startedAt: { gte: month3Start } }, select: { startedAt: true, durationSeconds: true }, take: 5000 }),
    getStudyCalendar(userId, 84, now).catch(() => null),
    xpTotals(userId),
    xpEarnedSince(userId, monthAgo),
    achievementGallery(userId).catch(() => null),
    listStudentSkills(userId),
    listTypedGoals(userId, now),
    db.learningPathEnrollment.findMany({ where: { userId }, select: { status: true } }),
  ]);

  const enrolled = enrollments.filter((row) => row.status === "ACTIVE").length;
  const completed = enrollments.filter((row) => row.status === "COMPLETED").length;
  const inProgress = enrolled;
  const lessonsCompleted = lessonProgressRows.filter((row) => row.status === "COMPLETED").length;
  const lessonsStarted = lessonProgressRows.length;
  const submitted = quizAttempts.length;
  const passes = quizAttempts.filter((row) => row.passed).length;
  const scored = quizAttempts.filter((row) => row.scorePercent !== null);
  const averageScore = scored.length > 0 ? Math.round(scored.reduce((sum, row) => sum + (row.scorePercent ?? 0), 0) / scored.length) : null;
  const studySeconds = studyAll._sum.durationSeconds ?? 0;
  const studySeconds30 = studyLast30._sum.durationSeconds ?? 0;
  const minutes = (seconds: number) => Math.round(seconds / 60);

  const countIn = <T,>(rows: T[], selector: (row: T) => Date | null, from: Date, to?: Date): number =>
    rows.filter((row) => {
      const at = selector(row);
      if (!at) return false;
      return to ? at >= from && at < to : at >= from;
    }).length;

  const pathCompleted = pathEnrollments.filter((row) => row.status === "COMPLETED").length;
  const pathEnrolledCount = pathEnrollments.filter((row) => row.status === "ACTIVE").length + pathCompleted;
  // Path progress: aggregate over enrollments via computed views (bounded).
  let pathPercentSum = 0;
  for (const enrollment of await db.learningPathEnrollment.findMany({ where: { userId, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { pathId: true }, take: 20 })) {
    const view = await getPathProgress(actor, enrollment.pathId).catch(() => null);
    if (view?.ok) pathPercentSum += view.data.percent;
  }

  const skillCategories = new Map<string, { demonstrated: number; active: number; total: number }>();
  for (const row of skills) {
    const key = row.skill.category;
    const bucket = skillCategories.get(key) ?? { demonstrated: 0, active: 0, total: 0 };
    bucket.total += 1;
    if (row.mastery === "DEMONSTRATED") bucket.demonstrated += 1;
    if (row.mastery && row.mastery !== "NOT_STARTED") bucket.active += 1;
    skillCategories.set(key, bucket);
  }

  return {
    courses: {
      enrolled,
      inProgress,
      completed,
      completionPercent: enrollments.length === 0 ? 0 : Math.round((completed / enrollments.length) * 100),
    },
    lessonsCompleted,
    lessonsStarted,
    quizAttempts: submitted,
    quizPasses: quizAggregate._count.id,
    quizPassRate: submitted === 0 ? 0 : Math.round((passes / submitted) * 100),
    averageScore,
    studyTimeMinutes: minutes(studySeconds),
    studyTimeLast30: minutes(studySeconds30),
    weeklyActivity: [
      { label: "3 weeks ago", lessons: countIn(lessonEvents, (row) => row.createdAt, week4Start, week3Start), quizzes: countIn(quizEvents, (row) => row.submittedAt, week4Start, week3Start), minutes: minutes(studyEvents30.filter((row) => row.startedAt >= week4Start && row.startedAt < week3Start).reduce((sum, row) => sum + row.durationSeconds, 0)) },
      { label: "2 weeks ago", lessons: countIn(lessonEvents, (row) => row.createdAt, week3Start, week2Start), quizzes: countIn(quizEvents, (row) => row.submittedAt, week3Start, week2Start), minutes: minutes(studyEvents30.filter((row) => row.startedAt >= week3Start && row.startedAt < week2Start).reduce((sum, row) => sum + row.durationSeconds, 0)) },
      { label: "Last week", lessons: countIn(lessonEvents, (row) => row.createdAt, week2Start, week1Start), quizzes: countIn(quizEvents, (row) => row.submittedAt, week2Start, week1Start), minutes: minutes(studyEvents30.filter((row) => row.startedAt >= week2Start && row.startedAt < week1Start).reduce((sum, row) => sum + row.durationSeconds, 0)) },
      { label: "This week", lessons: countIn(lessonEvents, (row) => row.createdAt, week1Start), quizzes: countIn(quizEvents, (row) => row.submittedAt, week1Start), minutes: minutes(studyEvents30.filter((row) => row.startedAt >= week1Start).reduce((sum, row) => sum + row.durationSeconds, 0)) },
    ],
    monthlyActivity: [
      { label: "2 months ago", lessons: countIn(lessonEvents90, (row) => row.createdAt, month3Start, month2Start), minutes: minutes(studyEvents90.filter((row) => row.startedAt >= month3Start && row.startedAt < month2Start).reduce((sum, row) => sum + row.durationSeconds, 0)) },
      { label: "Last month", lessons: countIn(lessonEvents90, (row) => row.createdAt, month2Start, month1Start), minutes: minutes(studyEvents90.filter((row) => row.startedAt >= month2Start && row.startedAt < month1Start).reduce((sum, row) => sum + row.durationSeconds, 0)) },
      { label: "This month", lessons: countIn(lessonEvents90, (row) => row.createdAt, month1Start), minutes: minutes(studyEvents90.filter((row) => row.startedAt >= month1Start).reduce((sum, row) => sum + row.durationSeconds, 0)) },
    ],
    streak: {
      currentStreak: streak?.currentStreak ?? 0,
      longestStreak: streak?.longestStreak ?? 0,
      timezone: streak?.timezone ?? "UTC",
      daysThisMonth: streak
        ? streak.qualifyingDays.filter((day) => day.startsWith(new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit" }).format(now))).length
        : 0,
    },
    xp: { total: xp.total, last30: xp30, byType: xp.byType },
    achievements: { earnedCount: gallery?.earned.length ?? 0, totalPublished: (gallery?.earned.length ?? 0) + (gallery?.locked.length ?? 0) },
    skills: [...skillCategories.entries()].map(([category, value]) => ({ category, ...value })).sort((a, b) => a.category.localeCompare(b.category)),
    goals: {
      active: goals.goals.filter((goal) => goal.status === "ACTIVE").length,
      completed: goals.goals.filter((goal) => goal.status === "COMPLETED").length,
    },
    paths: {
      enrolled: pathEnrolledCount,
      completed: pathCompleted,
      percent: pathEnrolledCount === 0 ? 0 : Math.round(pathPercentSum / pathEnrolledCount),
    },
  };
}
