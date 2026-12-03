import "server-only";
import { db } from "@/lib/db";
import { hasAssignmentPermission, listAssignedCourses, type AssignmentPermission } from "@/modules/instructors/assignments";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 13 — instructor workspace: dashboard aggregates, assigned-student
 * views, and course-question integration (Phase 10 community threads).
 *
 * Privacy walls (server-enforced):
 * - Instructors see ONLY students enrolled in courses they are assigned to.
 * - NEVER exposed: journal trades, AI journal conversations, broker
 *   credentials, payment records, unrelated private student data. The queries
 *   below select only course-learning fields by construction.
 * - Quiz scores/answers only when the assignment grants REVIEW_ASSESSMENTS;
 *   grading keys never leave the server.
 */

export interface InstructorDashboard {
  courses: Awaited<ReturnType<typeof listAssignedCourses>>;
  activeStudents: number;
  upcomingSessions: { id: string; title: string; startsAt: Date; courseId: string | null; registered: number }[];
  pendingQuestions: number;
  pendingAssessments: number;
  upcomingAppointments: { id: string; startsAt: Date; topic: string; studentName: string; status: string }[];
  mentorshipPrograms: { id: string; title: string; participants: number; status: string }[];
  recentActivity: { at: Date; description: string }[];
  recentCertificates: number;
}

export async function getInstructorDashboard(actor: SessionUser): Promise<InstructorDashboard> {
  const courses = await listAssignedCourses(actor.id);
  const courseIds = courses.map((course) => course.id);

  const [enrollments, sessions, questionThreads, pendingGrading, appointments, programMentorships, lessonCompletions] = await Promise.all([
    courseIds.length > 0
      ? db.courseEnrollment.findMany({ where: { courseId: { in: courseIds }, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { userId: true, status: true }, take: 2000 })
      : Promise.resolve([]),
    courseIds.length > 0
      ? db.liveSession.findMany({
          where: { OR: [{ createdById: actor.id }, ...(courseIds.length > 0 ? [{ courseId: { in: courseIds } }] : [])], startsAt: { gte: new Date() }, status: { in: ["SCHEDULED", "LIVE"] } },
          select: { id: true, title: true, startsAt: true, courseId: true, registrationCount: true },
          orderBy: { startsAt: "asc" },
          take: 5,
        })
      : Promise.resolve([]),
    courseIds.length > 0
      ? db.discussionThread.count({
          where: {
            space: { course: { id: { in: courseIds } } },
            status: "VISIBLE",
            posts: { none: { authorId: actor.id } },
          },
        })
      : Promise.resolve(0),
    courseIds.length > 0
      ? db.quizAnswer.count({
          where: {
            attempt: { quiz: { courseId: { in: courseIds } }, status: "SUBMITTED" },
            question: { type: "SHORT_ANSWER" },
            isCorrect: null,
          },
        })
      : Promise.resolve(0),
    db.instructorAppointment.findMany({
      where: { mentorId: actor.id, startsAt: { gte: new Date() }, status: { in: ["REQUESTED", "CONFIRMED"] } },
      include: { student: { select: { name: true, profile: { select: { displayName: true } } } } },
      orderBy: { startsAt: "asc" },
      take: 5,
    }),
    db.mentorshipProgramMentor.findMany({
      where: { mentorId: actor.id, program: { status: { in: ["ACTIVE", "APPLICATION_OPEN", "PUBLISHED"] } } },
      include: { program: { include: { _count: { select: { enrollments: true } } } } },
      take: 10,
    }),
    courseIds.length > 0
      ? db.lessonProgress.count({ where: { status: "COMPLETED", lesson: { courseId: { in: courseIds } }, updatedAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, take: 2000 })
      : Promise.resolve(0),
  ]);

  const recentActivity: { at: Date; description: string }[] = [];
  if (lessonCompletions > 0) recentActivity.push({ at: new Date(), description: `${lessonCompletions} lesson completion(s) in your courses in the last 7 days` });

  return {
    courses,
    activeStudents: new Set(enrollments.filter((row) => row.status === "ACTIVE").map((row) => row.userId)).size,
    upcomingSessions: sessions.map((session) => ({ id: session.id, title: session.title, startsAt: session.startsAt, courseId: session.courseId, registered: session.registrationCount })),
    pendingQuestions: questionThreads,
    pendingAssessments: pendingGrading,
    upcomingAppointments: appointments.map((appointment) => ({
      id: appointment.id,
      startsAt: appointment.startsAt,
      topic: appointment.topic,
      studentName: appointment.student.profile?.displayName ?? appointment.student.name ?? appointment.studentId,
      status: appointment.status,
    })),
    mentorshipPrograms: programMentorships.map((row) => ({ id: row.program.id, title: row.program.title, participants: row.program._count.enrollments, status: row.program.status })),
    recentActivity,
    recentCertificates: 0,
  };
}

// --- Assigned students ---------------------------------------------------------

export interface AssignedStudentRow {
  userId: string;
  displayName: string;
  email: string;
  courseTitle: string;
  courseId: string;
  enrollmentStatus: string;
  progress: number;
  lessonsCompleted: number;
  lessonsTotal: number;
  quizAttempts: number;
  quizPasses: number;
  lastActivityAt: Date | null;
}

/** Students in the instructor's assigned courses — real aggregates only. */
export async function listAssignedStudents(actor: SessionUser, courseId?: string): Promise<{ ok: boolean; rows: AssignedStudentRow[]; message?: string }> {
  const assignments = (await listAssignedCourses(actor.id)).filter((course) => course.status === "ACTIVE" && (!courseId || course.id === courseId));
  if (courseId && assignments.length === 0) return { ok: false, rows: [], message: "You are not assigned to this course." };
  const rows: AssignedStudentRow[] = [];
  for (const course of assignments.slice(0, 10)) {
    const enrollmentList = await db.courseEnrollment.findMany({
      where: { courseId: course.id, status: { in: ["ACTIVE", "COMPLETED"] } },
      include: { user: { select: { email: true, name: true, profile: { select: { displayName: true } } } } },
      orderBy: { lastActivityAt: "desc" },
      take: 100,
    });
    const canSeeScores = await hasAssignmentPermission(actor, course.id, "REVIEW_ASSESSMENTS");
    for (const enrollment of enrollmentList) {
      const lessonStats = await db.lesson.groupBy({ by: ["id"], where: { courseId: course.id, status: "PUBLISHED" }, _count: { id: true } }).then(async (modules) => modules.length);
      const lessonsCompleted = await db.lessonProgress.count({ where: { userId: enrollment.userId, status: "COMPLETED", lesson: { courseId: course.id } } });
      const quizRows = canSeeScores
        ? await db.quizAttempt.findMany({ where: { userId: enrollment.userId, quiz: { courseId: course.id }, status: "SUBMITTED" }, select: { passed: true }, take: 200 })
        : [];
      rows.push({
        userId: enrollment.userId,
        displayName: enrollment.user.profile?.displayName ?? enrollment.user.name ?? enrollment.user.email,
        email: enrollment.user.email,
        courseTitle: course.title,
        courseId: course.id,
        enrollmentStatus: enrollment.status,
        progress: enrollment.progress,
        lessonsCompleted,
        lessonsTotal: lessonStats,
        quizAttempts: quizRows.length,
        quizPasses: quizRows.filter((row) => row.passed).length,
        lastActivityAt: enrollment.lastActivityAt,
      });
    }
  }
  return { ok: true, rows: rows.sort((a, b) => b.progress - a.progress).slice(0, 200) };
}

/**
 * One student's learning profile for an authorized instructor. Only
 * course-learning fields are selected — journal/AI/billing data is
 * structurally excluded.
 */
export async function getAssignedStudentProfile(actor: SessionUser, studentId: string, courseId: string): Promise<{
  ok: boolean; message?: string; data?: {
    displayName: string; courseTitle: string; enrollmentStatus: string; progress: number; completedAt: Date | null;
    lessons: { title: string; status: string; completedAt: Date | null }[];
    quizAttempts: { quizTitle: string; scorePercent: number | null; passed: boolean | null; submittedAt: Date | null }[] | null;
    milestones: { title: string; earnedAt: Date }[];
    activeGoals: { title: string; targetValue: number | null; currentValue: number }[] | null;
    feedbackGiven: { comment: string; createdAt: Date; ratings: string }[];
  };
}> {
  const enrollment = await db.courseEnrollment.findUnique({
    where: { userId_courseId: { userId: studentId, courseId } },
    include: { course: { select: { id: true, title: true } }, user: { select: { name: true, email: true, profile: { select: { displayName: true } } } } },
  });
  if (!enrollment) return { ok: false, message: "Enrollment not found." };
  if (!(await hasAssignmentPermission(actor, courseId, "VIEW_ENROLLED_STUDENTS"))) {
    return { ok: false, message: "You are not authorized to view students in this course." };
  }
  const [lessons, milestones, notesFromMe] = await Promise.all([
    db.lessonProgress.findMany({
      where: { userId: studentId, lesson: { courseId } },
      include: { lesson: { select: { title: true, order: true } } },
      orderBy: { lesson: { order: "asc" } },
      take: 200,
    }),
    db.studentAchievement.findMany({
      where: { userId: studentId },
      include: { achievement: { select: { name: true } } },
      orderBy: { earnedAt: "desc" },
      take: 10,
    }),
    db.instructorFeedback.findMany({
      where: { authorId: studentId, instructorId: actor.id },
      select: { comment: true, createdAt: true, clarity: true, helpfulness: true, organization: true, responsiveness: true },
      take: 10,
    }),
  ]);
  const canSeeScores = await hasAssignmentPermission(actor, courseId, "REVIEW_ASSESSMENTS");
  const quizAttempts = canSeeScores
    ? await db.quizAttempt.findMany({
        where: { userId: studentId, quiz: { courseId }, status: "SUBMITTED" },
        include: { quiz: { select: { title: true } } },
        orderBy: { submittedAt: "desc" },
        take: 20,
      })
    : null;
  // Optional goal visibility: active learning goals referencing this course.
  const goals = await db.learningGoal.findMany({
    where: { userId: studentId, status: "ACTIVE", refType: "course", refId: courseId },
    select: { title: true, targetValue: true, currentValue: true },
    take: 10,
  });
  return {
    ok: true,
    data: {
      displayName: enrollment.user.profile?.displayName ?? enrollment.user.name ?? enrollment.user.email,
      courseTitle: enrollment.course.title,
      enrollmentStatus: enrollment.status,
      progress: enrollment.progress,
      completedAt: enrollment.completedAt,
      lessons: lessons.map((row) => ({ title: row.lesson.title, status: row.status, completedAt: row.completedAt })),
      quizAttempts: quizAttempts?.map((row) => ({ quizTitle: row.quiz.title, scorePercent: row.scorePercent, passed: row.passed, submittedAt: row.submittedAt })) ?? null,
      milestones: milestones.map((row) => ({ title: row.achievement.name, earnedAt: row.earnedAt })),
      activeGoals: goals,
      feedbackGiven: notesFromMe.map((row) => ({
        comment: row.comment,
        createdAt: row.createdAt,
        ratings: `clarity ${row.clarity} · helpful ${row.helpfulness} · organization ${row.organization} · responsiveness ${row.responsiveness}`,
      })),
    },
  };
}

/** Private teaching note about a student in an assigned course (stored as an
 * ADMIN_VISIBLE-locked MentorshipNote only when program-scoped; course-scoped
 * private notes use InstructorFeedback-less dedicated storage: we reuse the
 * MentorshipNote with programId null — see notes service). */

// --- Course questions (Phase 10 integration) -----------------------------------

/** Unanswered/recent question threads across assigned course spaces. */
export async function listCourseQuestions(actor: SessionUser, filter: "unanswered" | "recent" = "recent"): Promise<{
  ok: boolean; message?: string; rows?: {
    id: string; title: string; spaceTitle: string; courseTitle: string; authorName: string; postCount: number; lastPostAt: Date | null; courseId: string;
  }[];
}> {
  const assignments = (await listAssignedCourses(actor.id)).filter((course) => course.status === "ACTIVE");
  if (assignments.length === 0) return { ok: true, rows: [] };
  const canAnswer = await Promise.all(assignments.map(async (course) => ({ courseId: course.id, allowed: await hasAssignmentPermission(actor, course.id, "ANSWER_COURSE_QUESTIONS") })));
  const answerableCourses = canAnswer.filter((row) => row.allowed).map((row) => row.courseId);
  if (answerableCourses.length === 0) return { ok: true, rows: [] };
  const threads = await db.discussionThread.findMany({
    where: {
      space: { course: { id: { in: answerableCourses } } },
      status: "VISIBLE",
      ...(filter === "unanswered" ? { posts: { none: { authorId: actor.id } } } : {}),
    },
    include: {
      space: { select: { name: true, course: { select: { id: true, title: true } } } },
      author: { select: { name: true, profile: { select: { displayName: true } } } },
      _count: { select: { posts: true } },
    },
    orderBy: filter === "unanswered" ? { createdAt: "desc" } : { lastPostAt: "desc" },
    take: 50,
  });
  return {
    ok: true,
    rows: threads.map((thread) => ({
      id: thread.id,
      title: thread.title,
      spaceTitle: thread.space.name,
      courseTitle: thread.space.course?.title ?? "—",
      authorName: thread.author.profile?.displayName ?? thread.author.name ?? "—",
      postCount: thread._count.posts,
      lastPostAt: thread.lastPostAt,
      courseId: thread.space.course?.id ?? "",
    })),
  };
}
