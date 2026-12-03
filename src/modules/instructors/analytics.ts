import "server-only";
import { db } from "@/lib/db";
import { listAssignedCourses } from "@/modules/instructors/assignments";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 13 — instructor teaching analytics. Every figure is computed from
 * real records. Instructor ACTIONS (answers, grading, sessions) are reported
 * separately from student OUTCOMES (completion, pass rates) — pass rates are
 * explicitly labelled as one signal, never a teaching-quality score. No
 * trading profits, balances, volume or trade counts are involved anywhere.
 */

export interface TeachingAnalytics {
  windowDays: number;
  courses: { assigned: number };
  students: { active: number; completed: number; completionRate: number };
  lessons: { completedInWindow: number };
  assessments: { gradedByMe: number; averageScore: number | null; passRate: number; submissions: number };
  questions: { total: number; answeredByMe: number; responseRate: number };
  live: { sessionsHosted: number; attendanceRecords: number; averageAttendance: number };
  mentorship: { programs: number; participants: number; assignmentsCreated: number; appointmentsCompleted: number; feedbackAverage: number | null; feedbackCount: number };
}

export async function getTeachingAnalytics(actor: SessionUser, windowDays = 30): Promise<TeachingAnalytics> {
  const since = new Date(Date.now() - windowDays * 86_400_000);
  const courses = await listAssignedCourses(actor.id);
  const courseIds = courses.filter((course) => course.status === "ACTIVE").map((course) => course.id);

  const [enrollments, lessonCompletions, myGradings, submittedAttempts, courseThreads, threadsWhereIAnswered, hostedSessions, attendance, programRows, assignmentsCreated, appointmentsCompleted, feedbackAggregate] = await Promise.all([
    courseIds.length > 0 ? db.courseEnrollment.findMany({ where: { courseId: { in: courseIds } }, select: { status: true }, take: 2000 }) : Promise.resolve([]),
    courseIds.length > 0 ? db.lessonProgress.count({ where: { status: "COMPLETED", lesson: { courseId: { in: courseIds } }, completedAt: { gte: since } } }) : Promise.resolve(0),
    db.quizAnswer.count({ where: { attempt: { quiz: { courseId: { in: courseIds } }, submittedAt: { gte: since } }, isCorrect: { not: null } } }).catch(() => 0),
    courseIds.length > 0
      ? db.quizAttempt.findMany({ where: { quiz: { courseId: { in: courseIds } }, status: "SUBMITTED", submittedAt: { gte: since } }, select: { scorePercent: true, passed: true }, take: 1000 })
      : Promise.resolve([]),
    courseIds.length > 0 ? db.discussionThread.count({ where: { space: { course: { id: { in: courseIds } } }, status: "VISIBLE", createdAt: { gte: since } } }) : Promise.resolve(0),
    courseIds.length > 0
      ? db.discussionPost.count({ where: { authorId: actor.id, thread: { space: { course: { id: { in: courseIds } } } }, createdAt: { gte: since } } })
      : Promise.resolve(0),
    db.liveSession.count({ where: { createdById: actor.id, startsAt: { gte: since } } }),
    db.liveSessionAttendance.count({ where: { session: { createdById: actor.id }, updatedAt: { gte: since } } }).catch(() => 0),
    db.mentorshipProgramMentor.findMany({ where: { mentorId: actor.id, program: { status: { in: ["ACTIVE", "APPLICATION_OPEN", "PUBLISHED"] } } }, include: { program: { include: { _count: { select: { enrollments: { where: { status: "ACTIVE" } } } } } } }, take: 50 }),
    db.mentorshipAssignment.count({ where: { mentorId: actor.id, createdAt: { gte: since } } }),
    db.instructorAppointment.count({ where: { mentorId: actor.id, status: "COMPLETED", startsAt: { gte: since } } }),
    db.instructorFeedback.aggregate({ where: { instructorId: actor.id, status: "APPROVED" }, _avg: { clarity: true, helpfulness: true, organization: true, responsiveness: true }, _count: { id: true } }),
  ]);

  const sessionsHosted = hostedSessions;
  const attendanceRecords = sessionsHosted > 0
    ? await db.liveSessionAttendance.count({ where: { session: { createdById: actor.id } } }).catch(() => 0)
    : attendance;

  const scored = submittedAttempts.filter((row) => row.scorePercent !== null);
  const feedbackAverages = [feedbackAggregate._avg.clarity, feedbackAggregate._avg.helpfulness, feedbackAggregate._avg.organization, feedbackAggregate._avg.responsiveness].filter((value): value is number => value !== null);

  return {
    windowDays,
    courses: { assigned: courses.length },
    students: {
      active: enrollments.filter((row) => row.status === "ACTIVE").length,
      completed: enrollments.filter((row) => row.status === "COMPLETED").length,
      completionRate: enrollments.length === 0 ? 0 : Math.round((enrollments.filter((row) => row.status === "COMPLETED").length / enrollments.length) * 100),
    },
    lessons: { completedInWindow: lessonCompletions },
    assessments: {
      gradedByMe: myGradings,
      averageScore: scored.length > 0 ? Math.round(scored.reduce((sum, row) => sum + (row.scorePercent ?? 0), 0) / scored.length) : null,
      passRate: submittedAttempts.length === 0 ? 0 : Math.round((submittedAttempts.filter((row) => row.passed).length / submittedAttempts.length) * 100),
      submissions: submittedAttempts.length,
    },
    questions: {
      total: courseThreads,
      answeredByMe: threadsWhereIAnswered,
      responseRate: courseThreads === 0 ? 0 : Math.min(100, Math.round((threadsWhereIAnswered / courseThreads) * 100)),
    },
    live: {
      sessionsHosted,
      attendanceRecords,
      averageAttendance: sessionsHosted === 0 ? 0 : Math.round(attendanceRecords / sessionsHosted),
    },
    mentorship: {
      programs: programRows.length,
      participants: programRows.reduce((sum, row) => sum + row.program._count.enrollments, 0),
      assignmentsCreated,
      appointmentsCompleted,
      feedbackAverage: feedbackAverages.length > 0 && feedbackAggregate._count.id > 0
        ? Math.round((feedbackAverages.reduce((sum, value) => sum + value, 0) / feedbackAverages.length) * 10) / 10
        : null,
      feedbackCount: feedbackAggregate._count.id,
    },
  };
}
