"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { hasPermission, hasMinimumRole } from "@/modules/auth/roles";
import {
  addAttachment,
  archiveCourse,
  createLesson,
  createModule,
  createCourse,
  deleteAttachment,
  deleteLesson,
  deleteModule,
  deleteQuestion,
  duplicateLesson,
  enrollInCourse,
  moveLesson,
  moveModule,
  setCourseStatus,
  setLessonPrerequisite,
  updateCourse,
  updateLesson,
  updateModule,
  upsertQuestion,
  upsertQuiz,
} from "@/modules/courses/service";
import {
  attachmentSchema,
  courseCreateSchema,
  courseUpdateSchema,
  enrollSchema,
  lessonSchema,
  moduleSchema,
  questionSchema,
  quizSchema,
} from "@/modules/courses/schemas";
import { zodFieldErrors } from "@/modules/auth/helpers";
import type { FormState } from "@/types/actions";

/**
 * Course-engine server actions. Every action re-resolves the session and
 * re-verifies permissions; the service layer re-checks instructor ownership.
 */

async function requireCourseManager() {
  const user = await requireAuthenticatedUser("/dashboard");
  if (!hasPermission(user, "courses:manage")) {
    return null;
  }
  return user;
}

function err(message: string, fieldErrors?: Record<string, string[]>): FormState {
  return { status: "error", message, fieldErrors };
}

// ---------------------------------------------------------------------------
// Course CRUD
// ---------------------------------------------------------------------------

function coursePayload(formData: FormData): Record<string, unknown> {
  return {
    title: formData.get("title"),
    slug: formData.get("slug"),
    shortDescription: formData.get("shortDescription"),
    fullDescription: formData.get("fullDescription"),
    categoryId: formData.get("categoryId"),
    difficulty: formData.get("difficulty"),
    access: formData.get("access"),
    estimatedDurationHours: formData.get("estimatedDurationHours") || 0,
    thumbnailUrl: formData.get("thumbnailUrl") || undefined,
    coverImageUrl: formData.get("coverImageUrl") || undefined,
    objectives: formData.get("objectives") || undefined,
    prerequisites: formData.get("prerequisites") || undefined,
    seoTitle: formData.get("seoTitle") || undefined,
    seoDescription: formData.get("seoDescription") || undefined,
  };
}

export async function createCourseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to create courses.");

  const parsed = courseCreateSchema.safeParse(coursePayload(formData));
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await createCourse(user.id, parsed.data);
  if (!result.ok) return err(result.error.message, result.error.fields);

  revalidatePath("/admin/courses");
  revalidatePath("/instructor/courses");
  redirect(`/instructor/courses/${result.data.id}/edit`);
}

export async function updateCourseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit courses.");
  const courseId = String(formData.get("courseId") ?? "");

  const parsed = courseUpdateSchema.safeParse(coursePayload(formData));
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await updateCourse(user.id, user.role, courseId, parsed.data);
  if (!result.ok) return err(result.error.message, result.error.fields);

  revalidatePath(`/instructor/courses/${courseId}/edit`);
  revalidatePath(`/admin/courses/${courseId}/edit`);
  revalidatePath("/academy");
  return { status: "success", message: "Course details saved." };
}

export async function setCourseStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to change course status.");
  const courseId = String(formData.get("courseId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"].includes(status)) {
    return err("Unknown status.");
  }

  const result = await setCourseStatus(user.id, user.role, courseId, status as "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED");
  if (!result.ok) return err(result.error.message);

  revalidatePath("/admin/courses");
  revalidatePath("/instructor/courses");
  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath("/academy");
  return {
    status: "success",
    message: status === "PUBLISHED" ? "Course published — curriculum snapshot stored." : `Course status set to ${status}.`,
  };
}

export async function archiveCourseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to archive courses.");
  const courseId = String(formData.get("courseId") ?? "");
  const result = await archiveCourse(user.id, user.role, courseId);
  if (!result.ok) return err(result.error.message);
  revalidatePath("/admin/courses");
  revalidatePath("/instructor/courses");
  return { status: "success", message: "Course archived. Enrolled students keep their access." };
}

// ---------------------------------------------------------------------------
// Curriculum builder
// ---------------------------------------------------------------------------

export async function createModuleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit the curriculum.");
  const courseId = String(formData.get("courseId") ?? "");
  const parsed = moduleSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await createModule(user.id, user.role, courseId, parsed.data);
  if (!result.ok) return err(result.error.message, result.error.fields);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Module added." };
}

export async function updateModuleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit the curriculum.");
  const moduleId = String(formData.get("moduleId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const status = formData.get("status");
  const parsed = moduleSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await updateModule(
    user.id,
    user.role,
    moduleId,
    parsed.data,
    status === "PUBLISHED" || status === "DRAFT" ? status : undefined,
  );
  if (!result.ok) return err(result.error.message, result.error.fields);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Module saved." };
}

export async function deleteModuleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit the curriculum.");
  const moduleId = String(formData.get("moduleId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const result = await deleteModule(user.id, user.role, moduleId);
  if (!result.ok) return err(result.error.message);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Module deleted (with its lessons)." };
}

export async function moveModuleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to reorder the curriculum.");
  const moduleId = String(formData.get("moduleId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const direction = String(formData.get("direction") ?? "up") as "up" | "down";
  const result = await moveModule(user.id, user.role, moduleId, direction);
  if (!result.ok) return err(result.error.message);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Module moved." };
}

function lessonPayload(formData: FormData): Record<string, unknown> {
  const type = String(formData.get("type") ?? "ARTICLE");
  return {
    title: formData.get("title"),
    type,
    status: formData.get("status") ?? "DRAFT",
    isRequired: formData.get("isRequired") === "on",
    isPreview: formData.get("isPreview") === "on",
    durationMinutes: formData.get("durationMinutes") || 0,
    contentHtml: formData.get("contentHtml") || undefined,
    videoUrl: formData.get("videoUrl") || undefined,
    audioUrl: formData.get("audioUrl") || undefined,
    embedUrl: formData.get("embedUrl") || undefined,
    sourceUrl: formData.get("sourceUrl") || undefined,
  };
}

export async function createLessonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit lessons.");
  const moduleId = String(formData.get("moduleId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const parsed = lessonSchema.safeParse(lessonPayload(formData));
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await createLesson(user.id, user.role, moduleId, parsed.data);
  if (!result.ok) return err(result.error.message, result.error.fields);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  revalidatePath("/academy");
  return { status: "success", message: "Lesson created." };
}

export async function updateLessonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit lessons.");
  const lessonId = String(formData.get("lessonId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const parsed = lessonSchema.safeParse(lessonPayload(formData));
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await updateLesson(user.id, user.role, lessonId, parsed.data);
  if (!result.ok) return err(result.error.message, result.error.fields);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  revalidatePath("/academy");
  return { status: "success", message: "Lesson saved." };
}

export async function deleteLessonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit lessons.");
  const lessonId = String(formData.get("lessonId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const result = await deleteLesson(user.id, user.role, lessonId);
  if (!result.ok) return err(result.error.message);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Lesson deleted." };
}

export async function moveLessonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to reorder lessons.");
  const lessonId = String(formData.get("lessonId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const direction = String(formData.get("direction") ?? "up") as "up" | "down";
  const result = await moveLesson(user.id, user.role, lessonId, direction);
  if (!result.ok) return err(result.error.message);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Lesson moved." };
}

export async function duplicateLessonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit lessons.");
  const lessonId = String(formData.get("lessonId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const result = await duplicateLesson(user.id, user.role, lessonId);
  if (!result.ok) return err(result.error.message);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Lesson duplicated as a draft copy." };
}

export async function setPrerequisiteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit lessons.");
  const lessonId = String(formData.get("lessonId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const raw = String(formData.get("prerequisiteLessonId") ?? "");
  const result = await setLessonPrerequisite(user.id, user.role, lessonId, raw || null);
  if (!result.ok) return err(result.error.message);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: raw ? "Prerequisite set." : "Prerequisite cleared." };
}

export async function addAttachmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit lessons.");
  const lessonId = String(formData.get("lessonId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const parsed = attachmentSchema.safeParse({
    title: formData.get("title"),
    url: formData.get("url"),
  });
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));
  const result = await addAttachment(user.id, user.role, lessonId, parsed.data);
  if (!result.ok) return err(result.error.message, result.error.fields);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Attachment added." };
}

export async function deleteAttachmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to edit lessons.");
  const attachmentId = String(formData.get("attachmentId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const result = await deleteAttachment(user.id, user.role, attachmentId);
  if (!result.ok) return err(result.error.message);
  revalidatePath(`/admin/courses/${courseId}/curriculum`);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  return { status: "success", message: "Attachment removed." };
}

// ---------------------------------------------------------------------------
// Quiz authoring
// ---------------------------------------------------------------------------

function quizPayload(formData: FormData): Record<string, unknown> {
  return {
    title: formData.get("title"),
    instructions: formData.get("instructions") || undefined,
    passingScore: formData.get("passingScore") || 70,
    timeLimitMinutes: formData.get("timeLimitMinutes") || undefined,
    attemptLimit: formData.get("attemptLimit") || undefined,
    randomizeQuestions: formData.get("randomizeQuestions") === "on",
    randomizeOptions: formData.get("randomizeOptions") === "on",
    showCorrectAnswers: formData.get("showCorrectAnswers") === "on",
    published: formData.get("published") === "on",
  };
}

export async function upsertQuizAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to manage assessments.");
  const courseId = String(formData.get("courseId") ?? "");
  const lessonIdRaw = String(formData.get("lessonId") ?? "");
  const quizIdRaw = String(formData.get("quizId") ?? "");
  const parsed = quizSchema.safeParse(quizPayload(formData));
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await upsertQuiz(
    user.id,
    user.role,
    courseId,
    lessonIdRaw || null,
    quizIdRaw || null,
    parsed.data,
  );
  if (!result.ok) return err(result.error.message, result.error.fields);
  revalidatePath(`/instructor/courses/${courseId}/edit`);
  revalidatePath("/instructor/assessments");
  return { status: "success", message: quizIdRaw ? "Assessment saved." : "Assessment created." };
}

function questionPayload(formData: FormData): Record<string, unknown> {
  const options: { text: string; isCorrect: boolean }[] = [];
  for (let i = 0; i < 8; i += 1) {
    const text = formData.get(`optionText-${i}`);
    if (typeof text === "string" && text.trim()) {
      options.push({ text, isCorrect: formData.get(`optionCorrect-${i}`) === "on" });
    }
  }
  return {
    type: formData.get("type"),
    prompt: formData.get("prompt"),
    points: formData.get("points") || 1,
    explanation: formData.get("explanation") || undefined,
    options: options.length > 0 ? options : undefined,
    numericAnswer: formData.get("numericAnswer") || undefined,
    numericTolerance: formData.get("numericTolerance") || undefined,
    gradingNotes: formData.get("gradingNotes") || undefined,
  };
}

export async function upsertQuestionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to manage assessments.");
  const quizId = String(formData.get("quizId") ?? "");
  const questionId = String(formData.get("questionId") ?? "");
  const parsed = questionSchema.safeParse(questionPayload(formData));
  if (!parsed.success) return err("Please fix the highlighted fields.", zodFieldErrors(parsed.error));

  const result = await upsertQuestion(user.id, user.role, quizId, questionId || null, parsed.data);
  if (!result.ok) return err(result.error.message, result.error.fields);
  revalidatePath("/instructor/assessments");
  return { status: "success", message: questionId ? "Question saved." : "Question added." };
}

export async function deleteQuestionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireCourseManager();
  if (!user) return err("You are not authorized to manage assessments.");
  const questionId = String(formData.get("questionId") ?? "");
  const courseId = String(formData.get("courseId") ?? "");
  const result = await deleteQuestion(user.id, user.role, questionId);
  if (!result.ok) return err(result.error.message);
  if (courseId) {
    revalidatePath(`/admin/courses/${courseId}/curriculum`);
    revalidatePath(`/instructor/courses/${courseId}/edit`);
  }
  revalidatePath("/instructor/assessments");
  return { status: "success", message: "Question deleted." };
}

// ---------------------------------------------------------------------------
// Student enrollment (form action)
// ---------------------------------------------------------------------------

export async function enrollAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/academy");
  const parsed = enrollSchema.safeParse({ slug: formData.get("slug") });
  if (!parsed.success) return err("Invalid course.");

  const result = await enrollInCourse(user.id, parsed.data.slug);
  if (!result.ok) {
    return err(result.error.message);
  }
  redirect(`/learn/${parsed.data.slug}`);
}

// ---------------------------------------------------------------------------
// Admin: instructor assignment + categories
// ---------------------------------------------------------------------------

export async function assignInstructorAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/instructors");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");

  const courseId = String(formData.get("courseId") ?? "");
  const instructorId = String(formData.get("instructorId") ?? "");
  if (!courseId || !instructorId) return err("Choose a course and an instructor.");

  const instructor = await (await import("@/lib/db")).db.user.findUnique({
    where: { id: instructorId },
    select: { role: true, email: true },
  });
  if (!instructor) return err("Instructor account not found.");
  if (!["INSTRUCTOR", "ADMIN", "SUPER_ADMIN"].includes(instructor.role)) {
    return err("That account is not an instructor.");
  }
  const course = await (await import("@/lib/db")).db.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true },
  });
  if (!course) return err("Course not found.");

  const db = (await import("@/lib/db")).db;
  const existing = await db.courseInstructor.findUnique({
    where: { courseId_userId: { courseId, userId: instructorId } },
    select: { id: true },
  });
  if (existing) return err("That instructor is already assigned to this course.");

  await db.courseInstructor.create({ data: { courseId, userId: instructorId } });
  await (await import("@/lib/audit")).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "course.instructor_assigned",
    targetType: "course",
    targetId: courseId,
    metadata: { instructorId },
  });
  revalidatePath("/admin/instructors");
  revalidatePath("/instructor/courses");
  return { status: "success", message: `Instructor assigned to “${course.title}”.` };
}

export async function removeInstructorAssignmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/instructors");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const assignmentId = String(formData.get("assignmentId") ?? "");

  const db = (await import("@/lib/db")).db;
  const assignment = await db.courseInstructor.findUnique({
    where: { id: assignmentId },
    select: { id: true, courseId: true, user: { select: { email: true } } },
  });
  if (!assignment) return err("Assignment not found.");
  await db.courseInstructor.delete({ where: { id: assignmentId } });
  await (await import("@/lib/audit")).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "course.instructor_unassigned",
    targetType: "course",
    targetId: assignment.courseId,
    metadata: { instructorId: assignment.user.email },
  });
  revalidatePath("/admin/instructors");
  revalidatePath("/instructor/courses");
  return { status: "success", message: "Instructor assignment removed." };
}

export async function createCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/categories");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");

  const { slugify } = await import("@/lib/slug");
  const db = (await import("@/lib/db")).db;
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (name.length < 3 || name.length > 60) {
    return err("Category name must be 3–60 characters.");
  }
  const slug = slugify(name);
  const clash = await db.courseCategory.findUnique({ where: { slug }, select: { id: true } });
  if (clash) return err("A category with that name already exists.");

  const last = await db.courseCategory.findFirst({ orderBy: { order: "desc" }, select: { order: true } });
  await db.courseCategory.create({
    data: { name, slug, description: description || null, order: (last?.order ?? 0) + 1 },
  });
  revalidatePath("/admin/categories");
  revalidatePath("/academy");
  return { status: "success", message: `Category “${name}” created.` };
}

// ---------------------------------------------------------------------------
// Admin: certificate revocation
// ---------------------------------------------------------------------------

export async function revokeCertificateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const certificateId = String(formData.get("certificateId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  const db = (await import("@/lib/db")).db;
  const certificate = await db.certificate.findUnique({
    where: { id: certificateId },
    select: { id: true, revokedAt: true, verificationId: true },
  });
  if (!certificate) return err("Certificate not found.");
  if (certificate.revokedAt) return err("Certificate is already revoked.");

  await db.certificate.update({
    where: { id: certificateId },
    data: { revokedAt: new Date(), revokedReason: reason || "Revoked by the platform" },
  });
  await (await import("@/lib/audit")).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "certificate.revoked",
    targetType: "certificate",
    targetId: certificate.verificationId,
    metadata: { reason: reason || null },
  });
  revalidatePath("/admin");
  revalidatePath("/dashboard/certificates");
  return { status: "success", message: `Certificate ${certificate.verificationId} revoked.` };
}

// ---------------------------------------------------------------------------
// Instructor: short-answer grading
// ---------------------------------------------------------------------------

export async function gradeAnswerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/instructor/assessments");
  const { gradeShortAnswer } = await import("@/modules/courses/grading");
  const { gradeAnswerSchema } = await import("@/modules/courses/schemas");

  const parsed = gradeAnswerSchema.safeParse({
    answerId: formData.get("answerId"),
    isCorrect: formData.get("isCorrect") === "on",
    pointsAwarded: formData.get("pointsAwarded") || 0,
  });
  if (!parsed.success) return err("Invalid grading payload.");

  const result = await gradeShortAnswer(user.id, parsed.data.answerId, parsed.data.isCorrect, parsed.data.pointsAwarded);
  if (!result.ok) return err(result.error.message);

  revalidatePath("/instructor/assessments");
  revalidatePath("/instructor");
  return {
    status: "success",
    message: `Graded — attempt now at ${result.data.scorePercent}% (${result.data.status}).`,
  };
}
