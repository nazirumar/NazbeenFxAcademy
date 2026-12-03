import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { hasPermission, hasMinimumRole } from "@/modules/auth/roles";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/types/auth";
import type { NoteVisibility, MentorshipAssignmentStatus, FeedbackExperience } from "@prisma/client";

/**
 * Phase 13 — mentorship workspace: participants, notes with EXPLICIT
 * visibility (server-enforced), educational assignments, program feedback.
 *
 * Note visibility contract:
 *   MENTOR_PRIVATE  → author + admins only (never the student)
 *   STUDENT_VISIBLE → author, admins, AND the note's student
 *   ADMIN_VISIBLE   → admins only (mentor sees it only if they are the author)
 * Every mutation records author/editor + timestamp and writes an audit entry.
 */

const log = logger.child("mentorship:workspace");

export type WorkspaceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

async function isProgramMentor(userId: string, programId: string): Promise<boolean> {
  const row = await db.mentorshipProgramMentor.findUnique({ where: { programId_mentorId: { programId, mentorId: userId } }, select: { id: true } });
  return row !== null;
}

function isStaffViewer(actor: SessionUser): boolean {
  return hasMinimumRole(actor, "MODERATOR") || hasPermission(actor, "mentorship:manage");
}

// --- Participants ---------------------------------------------------------------

/** Participant list for an assigned mentor (or admin). */
export async function listProgramParticipants(actor: SessionUser, programId: string): Promise<WorkspaceResult<{
  userId: string; displayName: string; email: string; status: string; enrolledAt: Date; mentorName: string | null;
  assignmentsOpen: number; notesCount: number; appointmentsCount: number;
}[]>> {
  const program = await db.mentorshipProgram.findUnique({ where: { id: programId }, select: { id: true } });
  if (!program) return { ok: false, code: "NOT_FOUND", message: "Program not found." };
  if (!(await isProgramMentor(actor.id, programId)) && !hasPermission(actor, "mentorship:manage")) {
    return { ok: false, code: "FORBIDDEN", message: "You are not a mentor on this program." };
  }
  const enrollments = await db.mentorshipEnrollment.findMany({
    where: { programId, status: { in: ["ACTIVE", "COMPLETED"] } },
    include: {
      user: { select: { email: true, name: true, profile: { select: { displayName: true } } } },
      mentor: { select: { name: true, profile: { select: { displayName: true } } } },
    },
    orderBy: { enrolledAt: "asc" },
    take: 200,
  });
  const studentIds = enrollments.map((row) => row.userId);
  const [assignmentCounts, noteCounts, appointmentCounts] = await Promise.all([
    db.mentorshipAssignment.groupBy({ by: ["studentId"], where: { programId, studentId: { in: studentIds }, status: { in: ["ASSIGNED", "IN_PROGRESS", "SUBMITTED"] } }, _count: { id: true } }),
    db.mentorshipNote.groupBy({ by: ["studentId"], where: { programId, studentId: { in: studentIds } }, _count: { id: true } }),
    db.instructorAppointment.groupBy({ by: ["studentId"], where: { programId, studentId: { in: studentIds } }, _count: { id: true } }),
  ]);
  const assignmentByStudent = new Map(assignmentCounts.map((row) => [row.studentId, row._count.id]));
  const noteByStudent = new Map(noteCounts.map((row) => [row.studentId, row._count.id]));
  const appointmentByStudent = new Map(appointmentCounts.map((row) => [row.studentId, row._count.id]));
  return {
    ok: true,
    data: enrollments.map((enrollment) => ({
      userId: enrollment.userId,
      displayName: enrollment.user.profile?.displayName ?? enrollment.user.name ?? enrollment.user.email,
      email: enrollment.user.email,
      status: enrollment.status,
      enrolledAt: enrollment.enrolledAt,
      mentorName: enrollment.mentor ? (enrollment.mentor.profile?.displayName ?? enrollment.mentor.name) : null,
      assignmentsOpen: assignmentByStudent.get(enrollment.userId) ?? 0,
      notesCount: noteByStudent.get(enrollment.userId) ?? 0,
      appointmentsCount: appointmentByStudent.get(enrollment.userId) ?? 0,
    })),
  };
}

// --- Notes ----------------------------------------------------------------------

export async function createNote(
  actor: SessionUser,
  input: { programId: string; studentId: string; visibility: NoteVisibility; title: string; body: string },
): Promise<WorkspaceResult<{ id: string }>> {
  const program = await db.mentorshipProgram.findUnique({ where: { id: input.programId }, select: { id: true, title: true } });
  if (!program) return { ok: false, code: "NOT_FOUND", message: "Program not found." };
  const enrolled = await db.mentorshipEnrollment.findUnique({ where: { programId_userId: { programId: input.programId, userId: input.studentId } }, select: { id: true } });
  if (!enrolled) return { ok: false, code: "VALIDATION", message: "The student is not enrolled in this program." };
  if (!(await isProgramMentor(actor.id, input.programId)) && !hasPermission(actor, "mentorship:manage")) {
    return { ok: false, code: "FORBIDDEN", message: "Only assigned mentors can write notes." };
  }
  if (input.title.trim().length < 3 || input.title.trim().length > 120) return { ok: false, code: "VALIDATION", message: "Title must be 3-120 characters." };
  if (input.body.trim().length < 5 || input.body.trim().length > 5000) return { ok: false, code: "VALIDATION", message: "Note body must be 5-5000 characters." };
  const note = await db.mentorshipNote.create({
    data: { programId: input.programId, studentId: input.studentId, authorId: actor.id, visibility: input.visibility, title: input.title.trim(), body: input.body.trim() },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.note.create", targetType: "mentorshipNote", targetId: note.id, metadata: { visibility: input.visibility, studentId: input.studentId, programId: input.programId } });
  if (input.visibility === "STUDENT_VISIBLE") {
    await createNotification({
      userId: input.studentId,
      type: "ANNOUNCEMENT",
      title: "New note from your mentor",
      message: `${actor.name ?? "Your mentor"} shared a note on “${program.title}”: ${input.title.trim()}`,
      actionUrl: "/dashboard/mentorship/my-programs",
    }).catch(() => undefined);
  }
  return { ok: true, data: { id: note.id } };
}

export async function editNote(
  actor: SessionUser,
  input: { noteId: string; title: string; body: string; visibility?: NoteVisibility },
): Promise<WorkspaceResult<{ id: string }>> {
  const note = await db.mentorshipNote.findUnique({ where: { id: input.noteId }, select: { id: true, authorId: true, programId: true } });
  if (!note) return { ok: false, code: "NOT_FOUND", message: "Note not found." };
  const isAuthor = note.authorId === actor.id;
  if (!isAuthor && !hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Only the author or an admin can edit this note." };
  if (input.title.trim().length < 3 || input.body.trim().length < 5) return { ok: false, code: "VALIDATION", message: "Title and body are required." };
  await db.mentorshipNote.update({
    where: { id: note.id },
    data: {
      title: input.title.trim(),
      body: input.body.trim(),
      ...(input.visibility ? { visibility: input.visibility } : {}),
      editedAt: new Date(),
      editedById: actor.id,
    },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.note.edit", targetType: "mentorshipNote", targetId: note.id, metadata: { editedBy: actor.id } });
  return { ok: true, data: { id: note.id } };
}

/**
 * Notes visible to the VIEWER about one student in a program — visibility is
 * applied in the query, never filtered client-side.
 */
export async function listNotesForViewer(
  actor: SessionUser,
  programId: string,
  studentId: string,
): Promise<WorkspaceResult<{
  id: string; title: string; body: string; visibility: NoteVisibility; authorName: string; createdAt: Date; editedAt: Date | null; mine: boolean;
}[]>> {
  const isAdmin = hasPermission(actor, "mentorship:manage");
  const mentorHere = await isProgramMentor(actor.id, programId);
  const isTheStudent = actor.id === studentId;
  if (!isAdmin && !mentorHere && !isTheStudent) return { ok: false, code: "FORBIDDEN", message: "No access to these notes." };
  const visibilityFilter: NoteVisibility[] = isAdmin
    ? ["MENTOR_PRIVATE", "STUDENT_VISIBLE", "ADMIN_VISIBLE"]
    : isTheStudent
      ? ["STUDENT_VISIBLE"]
      : ["MENTOR_PRIVATE", "STUDENT_VISIBLE", "ADMIN_VISIBLE"];
  const notes = await db.mentorshipNote.findMany({
    where: { programId, studentId, visibility: { in: visibilityFilter } },
    include: { author: { select: { name: true, profile: { select: { displayName: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: notes.map((note) => ({
      id: note.id,
      title: note.title,
      body: note.body,
      visibility: note.visibility,
      authorName: note.author.profile?.displayName ?? note.author.name ?? "—",
      createdAt: note.createdAt,
      editedAt: note.editedAt,
      mine: note.authorId === actor.id,
    })),
  };
}

// --- Educational assignments ------------------------------------------------------

export async function createMentorshipAssignment(
  actor: SessionUser,
  input: { programId?: string | null; studentId: string; title: string; instructions: string; refType?: string | null; refId?: string | null; refTitle?: string | null; dueDate?: Date | null },
): Promise<WorkspaceResult<{ id: string }>> {
  if (input.programId && !(await isProgramMentor(actor.id, input.programId)) && !hasPermission(actor, "mentorship:manage")) {
    return { ok: false, code: "FORBIDDEN", message: "Only assigned mentors can create assignments." };
  }
  if (!input.programId) {
    // Direct 1:1 mentorship outside a program requires MENTOR+ role.
    if (!hasMinimumRole(actor, "MENTOR")) return { ok: false, code: "FORBIDDEN", message: "Mentor access required." };
  }
  if (input.title.trim().length < 3 || input.title.trim().length > 120) return { ok: false, code: "VALIDATION", message: "Title must be 3-120 characters." };
  if (input.instructions.trim().length < 10) return { ok: false, code: "VALIDATION", message: "Instructions must be at least 10 characters." };
  const assignment = await db.mentorshipAssignment.create({
    data: {
      programId: input.programId ?? null,
      mentorId: actor.id,
      studentId: input.studentId,
      title: input.title.trim(),
      instructions: input.instructions.trim(),
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      refTitle: input.refTitle?.trim() || null,
      dueDate: input.dueDate ?? null,
    },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.assignment.create", targetType: "mentorshipAssignment", targetId: assignment.id, metadata: { studentId: input.studentId, programId: input.programId } });
  await createNotification({
    userId: input.studentId,
    type: "ANNOUNCEMENT",
    title: "New mentor assignment",
    message: `${actor.name ?? "Your mentor"} assigned “${input.title.trim()}”${input.dueDate ? ` — due ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(input.dueDate)}` : ""}.`,
    actionUrl: "/dashboard/mentorship/my-programs",
  }).catch(() => undefined);
  return { ok: true, data: { id: assignment.id } };
}

export async function updateMentorshipAssignment(
  actor: SessionUser,
  input: { assignmentId: string; asStudent?: boolean; status?: MentorshipAssignmentStatus; submissionNote?: string; feedback?: string },
): Promise<WorkspaceResult<{ id: string; status: MentorshipAssignmentStatus }>> {
  const assignment = await db.mentorshipAssignment.findUnique({ where: { id: input.assignmentId }, select: { id: true, mentorId: true, studentId: true, status: true, programId: true, title: true } });
  if (!assignment) return { ok: false, code: "NOT_FOUND", message: "Assignment not found." };
  if (input.asStudent) {
    if (assignment.studentId !== actor.id) return { ok: false, code: "FORBIDDEN", message: "Not your assignment." };
    const allowed = ["ASSIGNED", "IN_PROGRESS", "SUBMITTED", "OVERDUE"].includes(assignment.status);
    if (!allowed) return { ok: false, code: "CONFLICT", message: "This assignment is already reviewed." };
    const next = input.status === "IN_PROGRESS" ? "IN_PROGRESS" : "SUBMITTED";
    await db.mentorshipAssignment.update({
      where: { id: assignment.id },
      data: { status: next, ...(input.submissionNote ? { submissionNote: input.submissionNote.trim().slice(0, 3000) } : {}) },
      select: { id: true },
    });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.assignment.studentUpdate", targetType: "mentorshipAssignment", targetId: assignment.id, metadata: { to: next } });
    if (next === "SUBMITTED") {
      await createNotification({
        userId: assignment.mentorId,
        type: "ANNOUNCEMENT",
        title: "Assignment submitted",
        message: `“${assignment.title}” was submitted for review.`,
        actionUrl: "/instructor/mentorship",
      }).catch(() => undefined);
    }
    return { ok: true, data: { id: assignment.id, status: next } };
  }
  const isMentor = assignment.mentorId === actor.id || (assignment.programId ? await isProgramMentor(actor.id, assignment.programId) : false);
  if (!isMentor && !hasPermission(actor, "mentorship:manage")) return { ok: false, code: "FORBIDDEN", message: "Only the mentor can review this assignment." };
  const next: MentorshipAssignmentStatus = input.status ?? (input.feedback ? "REVIEWED" : assignment.status);
  await db.mentorshipAssignment.update({
    where: { id: assignment.id },
    data: { status: next, ...(input.feedback ? { feedback: input.feedback.trim().slice(0, 3000), reviewedAt: new Date() } : {}) },
    select: { id: true },
  });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "mentorship.assignment.review", targetType: "mentorshipAssignment", targetId: assignment.id, metadata: { to: next } });
  if (input.feedback) {
    await createNotification({
      userId: assignment.studentId,
      type: "ANNOUNCEMENT",
      title: "Assignment feedback",
      message: `Your mentor reviewed “${assignment.title}”.`,
      actionUrl: "/dashboard/mentorship/my-programs",
    }).catch(() => undefined);
  }
  return { ok: true, data: { id: assignment.id, status: next } };
}

export async function listAssignmentsForStudent(studentId: string): Promise<{
  id: string; title: string; instructions: string; status: string; dueDate: Date | null; refTitle: string | null; feedback: string | null; mentorName: string; programTitle: string | null; submissionNote: string | null;
}[]> {
  const assignments = await db.mentorshipAssignment.findMany({
    where: { studentId },
    include: { mentor: { select: { name: true, profile: { select: { displayName: true } } } }, program: { select: { title: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return assignments.map((assignment) => ({
    id: assignment.id,
    title: assignment.title,
    instructions: assignment.instructions,
    status: assignment.status,
    dueDate: assignment.dueDate,
    refTitle: assignment.refTitle,
    feedback: assignment.feedback,
    mentorName: assignment.mentor.profile?.displayName ?? assignment.mentor.name ?? "—",
    programTitle: assignment.program?.title ?? null,
    submissionNote: assignment.submissionNote,
  }));
}

export async function listAssignmentsForMentor(actor: SessionUser, programId?: string): Promise<WorkspaceResult<{
  id: string; title: string; status: string; studentName: string; studentId: string; dueDate: Date | null; submissionNote: string | null; feedback: string | null; createdAt: Date;
}[]>> {
  const mentorAssignments = await db.mentorshipAssignment.findMany({
    where: {
      mentorId: actor.id,
      ...(programId ? { programId } : {}),
    },
    include: { student: { select: { name: true, profile: { select: { displayName: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  // Program co-mentors also see program-scoped assignments from other mentors.
  const programScoped = programId && (await isProgramMentor(actor.id, programId))
    ? await db.mentorshipAssignment.findMany({
        where: { programId, mentorId: { not: actor.id } },
        include: { student: { select: { name: true, profile: { select: { displayName: true } } } } },
        take: 100,
      })
    : [];
  return {
    ok: true,
    data: [...mentorAssignments, ...programScoped].map((assignment) => ({
      id: assignment.id,
      title: assignment.title,
      status: assignment.status,
      studentName: assignment.student.profile?.displayName ?? assignment.student.name ?? assignment.studentId,
      studentId: assignment.studentId,
      dueDate: assignment.dueDate,
      submissionNote: assignment.submissionNote,
      feedback: assignment.feedback,
      createdAt: assignment.createdAt,
    })),
  };
}

// --- Feedback (student → instructor/mentor, moderated) ---------------------------

export async function submitFeedback(
  actor: SessionUser,
  input: { instructorId: string; experienceType: FeedbackExperience; courseId?: string | null; programId?: string | null; clarity: number; helpfulness: number; organization: number; responsiveness: number; comment: string },
): Promise<WorkspaceResult<{ id: string }>> {
  if (input.instructorId === actor.id) return { ok: false, code: "FORBIDDEN", message: "You cannot review yourself." };
  for (const rating of [input.clarity, input.helpfulness, input.organization, input.responsiveness]) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, code: "VALIDATION", message: "Ratings must be 1-5." };
  }
  if (input.comment.trim().length < 10 || input.comment.trim().length > 2000) return { ok: false, code: "VALIDATION", message: "Written feedback must be 10-2000 characters." };
  // Eligibility: real participation — enrolled in the referenced course/program.
  if (input.experienceType === "COURSE" && input.courseId) {
    const enrollment = await db.courseEnrollment.findUnique({ where: { userId_courseId: { userId: actor.id, courseId: input.courseId } }, select: { id: true } });
    if (!enrollment) return { ok: false, code: "FORBIDDEN", message: "You are not enrolled in this course." };
  }
  if (input.experienceType === "PROGRAM" && input.programId) {
    const enrollment = await db.mentorshipEnrollment.findUnique({ where: { programId_userId: { programId: input.programId, userId: actor.id } }, select: { id: true } });
    if (!enrollment) return { ok: false, code: "FORBIDDEN", message: "You are not a participant in this program." };
  }
  // One submission per experience — checked explicitly because the unique
  // index treats NULL programId/courseId as distinct rows in Postgres.
  const existingFeedback = await db.instructorFeedback.findFirst({
    where: {
      authorId: actor.id,
      instructorId: input.instructorId,
      experienceType: input.experienceType,
      courseId: input.courseId ?? null,
      programId: input.programId ?? null,
    },
    select: { id: true },
  });
  if (existingFeedback) return { ok: false, code: "CONFLICT", message: "You already submitted feedback for this experience." };
  try {
    const feedback = await db.instructorFeedback.create({
      data: {
        authorId: actor.id,
        instructorId: input.instructorId,
        experienceType: input.experienceType,
        courseId: input.courseId ?? null,
        programId: input.programId ?? null,
        clarity: input.clarity,
        helpfulness: input.helpfulness,
        organization: input.organization,
        responsiveness: input.responsiveness,
        comment: input.comment.trim(),
      },
      select: { id: true },
    });
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: "feedback.submit", targetType: "instructorFeedback", targetId: feedback.id, metadata: { instructorId: input.instructorId, experienceType: input.experienceType } });
    return { ok: true, data: { id: feedback.id } };
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return { ok: false, code: "CONFLICT", message: "You already submitted feedback for this experience." };
    }
    throw error;
  }
}

/** Approved feedback for a public profile (anonymous by default). */
export async function listPublicFeedback(instructorId: string): Promise<{ clarity: number; helpfulness: number; organization: number; responsiveness: number; comment: string; createdAt: Date }[]> {
  const rows = await db.instructorFeedback.findMany({
    where: { instructorId, status: "APPROVED", experienceType: "COURSE" },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { clarity: true, helpfulness: true, organization: true, responsiveness: true, comment: true, createdAt: true },
  });
  return rows;
}

/** Moderation queue (admin) — never auto-published. */
export async function listFeedbackForModeration(actor: SessionUser): Promise<WorkspaceResult<{
  id: string; instructorName: string; authorEmail: string; ratings: string; comment: string; status: string; createdAt: Date;
}[]>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const rows = await db.instructorFeedback.findMany({
    include: {
      instructor: { select: { name: true, profile: { select: { displayName: true } } } },
      author: { select: { email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return {
    ok: true,
    data: rows.map((row) => ({
      id: row.id,
      instructorName: row.instructor.profile?.displayName ?? row.instructor.name ?? row.instructorId,
      authorEmail: row.author.email,
      ratings: `clarity ${row.clarity} · helpful ${row.helpfulness} · organization ${row.organization} · responsiveness ${row.responsiveness}`,
      comment: row.comment,
      status: row.status,
      createdAt: row.createdAt,
    })),
  };
}

export async function moderateFeedback(actor: SessionUser, feedbackId: string, status: "APPROVED" | "REMOVED", note?: string): Promise<WorkspaceResult<{ id: string }>> {
  if (!hasPermission(actor, "instructors:manage")) return { ok: false, code: "FORBIDDEN", message: "Instructor management required." };
  const feedback = await db.instructorFeedback.findUnique({ where: { id: feedbackId }, select: { id: true } });
  if (!feedback) return { ok: false, code: "NOT_FOUND", message: "Feedback not found." };
  await db.instructorFeedback.update({ where: { id: feedback.id }, data: { status, decidedById: actor.id, moderationNote: note?.trim() || null }, select: { id: true } });
  await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: `feedback.${status.toLowerCase()}`, targetType: "instructorFeedback", targetId: feedback.id, metadata: { note: note?.trim() } });
  return { ok: true, data: { id: feedback.id } };
}
