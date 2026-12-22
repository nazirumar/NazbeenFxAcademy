import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { sanitizeLessonHtml } from "@/lib/sanitize";
import { slugify } from "@/lib/slug";
import { fail, ok, type ApiResult } from "@/types/api";
import {
  attachmentSchema,
  courseCreateSchema,
  courseUpdateSchema,
  lessonSchema,
  moduleSchema,
  questionSchema,
  quizSchema,
  type CourseCreateInput,
  type CourseUpdateInput,
  type LessonInput,
  type QuestionInput,
  type QuizInput,
} from "@/modules/courses/schemas";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import {
  isManagedAttachmentUrl,
  isSafeExternalUrl,
  parseManagedStorageKey,
  type CourseResourceMimeType,
} from "@/modules/courses/media-validation";
import {
  buildCourseStorageKey,
  courseMediaConfigured,
  putCourseResource,
  removeCourseResource,
} from "@/modules/courses/media-storage";

/**
 * Course-engine write service. Authorization is resolved by the CALLER for
 * role checks, but ownership (assigned instructor) is re-verified HERE for
 * every instructor-scoped mutation — defense in depth against IDOR.
 */

function zodFields(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}

function validate(raw: unknown, schema: z.ZodTypeAny): ApiResult<never> | null {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return null;
  return fail("VALIDATION", "Please fix the highlighted fields.", zodFields(parsed.error));
}

// ---------------------------------------------------------------------------
// Course CRUD
// ---------------------------------------------------------------------------

export async function createCourse(
  actorId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string; slug: string }>> {
  const invalid = validate(raw, courseCreateSchema);
  if (invalid) return invalid;
  const input = raw as CourseCreateInput;

  const clash = await db.course.findUnique({ where: { slug: input.slug }, select: { id: true } });
  if (clash) {
    return fail("CONFLICT", "That slug is already used by another course.", {
      slug: ["Slug already in use"],
    });
  }

  const category = await db.courseCategory.findUnique({ where: { id: input.categoryId }, select: { id: true } });
  if (!category) return fail("VALIDATION", "Unknown category.", { categoryId: ["Unknown category"] });

  const course = await db.course.create({
    data: {
      title: input.title,
      slug: input.slug,
      shortDescription: input.shortDescription,
      fullDescription: input.fullDescription,
      categoryId: input.categoryId,
      difficulty: input.difficulty,
      access: input.access,
      estimatedDurationHours: input.estimatedDurationHours,
      status: "DRAFT",
      createdById: actorId,
    },
    select: { id: true, slug: true },
  });

  // The creator (if instructor) is assigned automatically.
  const creator = await db.user.findUnique({ where: { id: actorId }, select: { role: true } });
  if (creator?.role === "INSTRUCTOR") {
    await db.courseInstructor.create({ data: { courseId: course.id, userId: actorId } }).catch(() => null);
  }

  await writeAudit({
    actorId,
    action: "course.created",
    targetType: "course",
    targetId: course.id,
    metadata: { slug: course.slug, title: input.title },
  });

  return ok(course);
}

export async function updateCourse(
  actorId: string,
  actorRole: string,
  courseId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string; slug: string }>> {
  const invalid = validate(raw, courseUpdateSchema);
  if (invalid) return invalid;
  const input = raw as CourseUpdateInput;

  const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true, slug: true } });
  if (!course) return fail("NOT_FOUND", "Course not found.");
  const guard = await assertCourseEditable(actorId, actorRole, courseId);
  if (!guard.ok) return guard;

  if (input.slug !== course.slug) {
    const clash = await db.course.findUnique({ where: { slug: input.slug }, select: { id: true } });
    if (clash && clash.id !== courseId) {
      return fail("CONFLICT", "That slug is already used by another course.", {
        slug: ["Slug already in use"],
      });
    }
  }
  const category = await db.courseCategory.findUnique({ where: { id: input.categoryId }, select: { id: true } });
  if (!category) return fail("VALIDATION", "Unknown category.", { categoryId: ["Unknown category"] });

  const updated = await db.course.update({
    where: { id: courseId },
    data: {
      title: input.title,
      slug: input.slug,
      shortDescription: input.shortDescription,
      fullDescription: input.fullDescription,
      categoryId: input.categoryId,
      difficulty: input.difficulty,
      access: input.access,
      estimatedDurationHours: input.estimatedDurationHours,
      thumbnailUrl: input.thumbnailUrl || null,
      coverImageUrl: input.coverImageUrl || null,
      objectives: splitLines(input.objectives) ?? Prisma.JsonNull,
      prerequisites: splitLines(input.prerequisites) ?? Prisma.JsonNull,
      seoTitle: input.seoTitle || null,
      seoDescription: input.seoDescription || null,
    },
    select: { id: true, slug: true },
  });

  await writeAudit({
    actorId,
    action: "course.updated",
    targetType: "course",
    targetId: courseId,
    metadata: { slug: updated.slug },
  });
  return ok(updated);
}

function splitLines(raw: string | undefined): string[] | null | undefined {
  if (raw === undefined) return undefined;
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 20);
  return lines.length > 0 ? lines : null;
}

/** Instructor ownership check — admins always pass, instructors only their assignments. */
async function assertCourseEditable(
  actorId: string,
  actorRole: string,
  courseId: string,
): Promise<ApiResult<{ id: string }>> {
  if (["ADMIN", "SUPER_ADMIN"].includes(actorRole)) return ok({ id: courseId });
  if (actorRole === "INSTRUCTOR") {
    const assignment = await db.courseInstructor.findFirst({
      where: { courseId, userId: actorId },
      select: { id: true },
    });
    if (assignment) return ok({ id: courseId });
    return fail("FORBIDDEN", "You are not the instructor of this course.");
  }
  return fail("FORBIDDEN", "Not authorized to manage courses.");
}

// ---------------------------------------------------------------------------
// Publishing (validation + curriculum snapshot)
// ---------------------------------------------------------------------------

export type PublishChecklistItem = { key: string; label: string; ok: boolean; detail?: string };

export type CoursePublishChecklistInput = {
  title: string;
  shortDescription: string;
  fullDescription: string;
  categoryId: string | null;
  modules: Array<{
    status: string;
    lessons: Array<{
      title: string;
      status: string;
      type: string;
      contentHtml: string | null;
      videoUrl: string | null;
      audioUrl: string | null;
      embedUrl: string | null;
      sourceUrl: string | null;
      quiz: { published: boolean; _count: { questions: number } } | null;
    }>;
  }>;
};

export function evaluatePublishChecklist(course: CoursePublishChecklistInput): PublishChecklistItem[] {
  const publishedModules = course.modules.filter((m) => m.status === "PUBLISHED");
  const publishedLessons = publishedModules.flatMap((m) => m.lessons.filter((l) => l.status === "PUBLISHED"));
  const missingMedia = publishedLessons.filter((l) => {
    if (l.type === "ARTICLE") return !l.contentHtml?.trim();
    if (l.type === "VIDEO") return !l.videoUrl?.trim();
    if (l.type === "AUDIO") return !l.audioUrl?.trim();
    if (l.type === "EMBED") return !l.embedUrl?.trim();
    if (l.type === "PDF") return !l.sourceUrl?.trim();
    if (l.type === "QUIZ") return !l.quiz || !l.quiz.published || l.quiz._count.questions < 1;
    if (l.type === "LIVE") return false;
    return false;
  });

  return [
    { key: "title", label: "Course title is set", ok: course.title.trim().length >= 3 },
    { key: "shortDescription", label: "Short description is at least 20 characters", ok: course.shortDescription.trim().length >= 20 },
    { key: "fullDescription", label: "Full description is at least 50 characters", ok: course.fullDescription.trim().length >= 50 },
    { key: "category", label: "Category is assigned", ok: Boolean(course.categoryId) },
    { key: "module", label: "At least one published module", ok: publishedModules.length > 0, detail: `${publishedModules.length} published module(s)` },
    { key: "lesson", label: "At least one published lesson in a published module", ok: publishedLessons.length > 0, detail: `${publishedLessons.length} published lesson(s)` },
    {
      key: "lessonContent",
      label: "Published lessons have required content/media",
      ok: missingMedia.length === 0,
      detail: missingMedia.length > 0 ? `Missing: ${missingMedia.slice(0, 3).map((l) => l.title).join(", ")}${missingMedia.length > 3 ? "…" : ""}` : undefined,
    },
  ];
}

export async function getCoursePublishChecklist(courseId: string): Promise<ApiResult<PublishChecklistItem[]>> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      title: true,
      shortDescription: true,
      fullDescription: true,
      categoryId: true,
      modules: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          title: true,
          status: true,
          lessons: {
            orderBy: { order: "asc" },
            select: {
              id: true,
              title: true,
              status: true,
              type: true,
              contentHtml: true,
              videoUrl: true,
              audioUrl: true,
              embedUrl: true,
              sourceUrl: true,
              quiz: { select: { id: true, published: true, _count: { select: { questions: true } } } },
            },
          },
        },
      },
    },
  });
  if (!course) return fail("NOT_FOUND", "Course not found.");
  return ok(evaluatePublishChecklist(course));
}

export async function setCourseStatus(
  actorId: string,
  actorRole: string,
  courseId: string,
  status: "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED",
): Promise<ApiResult<{ id: string; status: string }>> {
  const guard = await assertCourseEditable(actorId, actorRole, courseId);
  if (!guard.ok) return guard;

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true, title: true, slug: true, shortDescription: true, fullDescription: true,
      status: true, categoryId: true, difficulty: true, access: true,
    },
  });
  if (!course) return fail("NOT_FOUND", "Course not found.");

  if (status === "PUBLISHED") {
    const checklist = await getCoursePublishChecklist(courseId);
    if (!checklist.ok) return checklist;
    const problems = checklist.data.filter((i) => !i.ok).map((i) => i.label.toLowerCase());
    if (problems.length > 0) {
      return fail(
        "CONFLICT",
        `Cannot publish yet — fix: ${problems.join(", ")}.`,
      );
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const result = await tx.course.update({
      where: { id: courseId },
      data: { status },
      select: { id: true, status: true },
    });
    if (status === "PUBLISHED") {
      // Snapshot the published curriculum — later edits never reinterpret
      // historical progress or attempts.
      const snapshot = await tx.course.findUnique({
        where: { id: courseId },
        select: {
          title: true, slug: true,
          modules: {
            orderBy: { order: "asc" },
            select: {
              title: true, order: true, status: true,
              lessons: { orderBy: { order: "asc" }, select: { slug: true, title: true, type: true, order: true, isRequired: true, status: true } },
            },
          },
        },
      });
      const last = await tx.contentRevision.findFirst({
        where: { courseId },
        orderBy: { revision: "desc" },
        select: { revision: true },
      });
      await tx.contentRevision.create({
        data: {
          courseId,
          revision: (last?.revision ?? 0) + 1,
          snapshot: snapshot ?? {},
          publishedById: actorId,
        },
      });
    }
    return result;
  });

  await writeAudit({
    actorId,
    action: "course.status_changed",
    targetType: "course",
    targetId: courseId,
    metadata: { from: course.status, to: status },
  });
  return ok(updated);
}

export async function archiveCourse(
  actorId: string,
  actorRole: string,
  courseId: string,
): Promise<ApiResult<{ id: string }>> {
  const result = await setCourseStatus(actorId, actorRole, courseId, "ARCHIVED");
  if (!result.ok) return result;
  return ok({ id: result.data.id });
}

// ---------------------------------------------------------------------------
// Curriculum builder (modules, lessons, ordering)
// ---------------------------------------------------------------------------

export async function createModule(
  actorId: string,
  actorRole: string,
  courseId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string }>> {
  const invalid = validate(raw, moduleSchema);
  if (invalid) return invalid;
  const input = raw as { title: string; description?: string };
  const guard = await assertCourseEditable(actorId, actorRole, courseId);
  if (!guard.ok) return guard;

  const last = await db.courseModule.findFirst({
    where: { courseId },
    orderBy: { order: "desc" },
    select: { order: true },
  });
  const created = await db.courseModule.create({
    data: {
      courseId,
      title: input.title,
      description: input.description || null,
      order: (last?.order ?? -1) + 1,
    },
    select: { id: true },
  });
  return ok(created);
}

export async function updateModule(
  actorId: string,
  actorRole: string,
  moduleId: string,
  raw: unknown,
  status?: "DRAFT" | "PUBLISHED",
): Promise<ApiResult<{ id: string }>> {
  const invalid = validate(raw, moduleSchema);
  if (invalid) return invalid;
  const input = raw as { title: string; description?: string };
  const moduleRow = await db.courseModule.findUnique({
    where: { id: moduleId },
    select: { id: true, courseId: true },
  });
  if (!moduleRow) return fail("NOT_FOUND", "Module not found.");
  const guard = await assertCourseEditable(actorId, actorRole, moduleRow.courseId);
  if (!guard.ok) return guard;

  const updated = await db.courseModule.update({
    where: { id: moduleId },
    data: {
      title: input.title,
      description: input.description || null,
      ...(status ? { status } : {}),
    },
    select: { id: true },
  });
  return ok(updated);
}

export async function deleteModule(
  actorId: string,
  actorRole: string,
  moduleId: string,
): Promise<ApiResult<{ id: string }>> {
  const moduleRow = await db.courseModule.findUnique({
    where: { id: moduleId },
    select: { id: true, courseId: true },
  });
  if (!moduleRow) return fail("NOT_FOUND", "Module not found.");
  const guard = await assertCourseEditable(actorId, actorRole, moduleRow.courseId);
  if (!guard.ok) return guard;

  // Modules own lessons + quizzes + progress — deletion is destructive, so
  // archived courses are the soft path; explicit delete cascades.
  await db.courseModule.delete({ where: { id: moduleId } });
  await writeAudit({
    actorId,
    action: "module.deleted",
    targetType: "course",
    targetId: moduleRow.courseId,
    metadata: { moduleId },
  });
  return ok({ id: moduleId });
}

/** Moves a module up/down (accessible ordering — no drag-and-drop required). */
export async function moveModule(
  actorId: string,
  actorRole: string,
  moduleId: string,
  direction: "up" | "down",
): Promise<ApiResult<{ id: string }>> {
  const moduleRow = await db.courseModule.findUnique({
    where: { id: moduleId },
    select: { id: true, courseId: true, order: true },
  });
  if (!moduleRow) return fail("NOT_FOUND", "Module not found.");
  const guard = await assertCourseEditable(actorId, actorRole, moduleRow.courseId);
  if (!guard.ok) return guard;

  const siblings = await db.courseModule.findMany({
    where: { courseId: moduleRow.courseId },
    orderBy: { order: "asc" },
    select: { id: true, order: true },
  });
  const index = siblings.findIndex((m) => m.id === moduleId);
  const swapWith = direction === "up" ? siblings[index - 1] : siblings[index + 1];
  if (!swapWith) return ok({ id: moduleId });

  await db.$transaction([
    db.courseModule.update({ where: { id: moduleRow.id }, data: { order: swapWith.order } }),
    db.courseModule.update({ where: { id: swapWith.id }, data: { order: moduleRow.order } }),
  ]);
  return ok({ id: moduleId });
}

export async function createLesson(
  actorId: string,
  actorRole: string,
  moduleId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string; slug: string }>> {
  const invalid = validate(raw, lessonSchema);
  if (invalid) return invalid;
  const input = raw as LessonInput;
  const moduleRow = await db.courseModule.findUnique({
    where: { id: moduleId },
    select: { id: true, courseId: true },
  });
  if (!moduleRow) return fail("NOT_FOUND", "Module not found.");
  const guard = await assertCourseEditable(actorId, actorRole, moduleRow.courseId);
  if (!guard.ok) return guard;

  const slugBase = slugify(input.title);
  const clash = await db.lesson.findFirst({
    where: { courseId: moduleRow.courseId, slug: { startsWith: slugBase } },
    select: { slug: true },
  });
  let slug = slugBase;
  if (clash) {
    let n = 2;
    while (await db.lesson.findFirst({ where: { courseId: moduleRow.courseId, slug: `${slugBase}-${n}` }, select: { id: true } })) n += 1;
    slug = `${slugBase}-${n}`;
  }

  const contentHtml = input.contentHtml ? sanitizeLessonHtml(input.contentHtml) : null;
  const last = await db.lesson.findFirst({
    where: { moduleId },
    orderBy: { order: "desc" },
    select: { order: true },
  });

  const created = await db.lesson.create({
    data: {
      courseId: moduleRow.courseId,
      moduleId,
      slug,
      title: input.title,
      type: input.type,
      status: input.status,
      isRequired: input.isRequired,
      isPreview: input.isPreview,
      durationMinutes: input.durationMinutes,
      contentHtml,
      videoUrl: input.videoUrl || null,
      audioUrl: input.audioUrl || null,
      embedUrl: input.embedUrl || null,
      sourceUrl: input.sourceUrl || null,
      order: (last?.order ?? -1) + 1,
    },
    select: { id: true, slug: true },
  });
  return ok(created);
}

export async function updateLesson(
  actorId: string,
  actorRole: string,
  lessonId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string; slug: string }>> {
  const invalid = validate(raw, lessonSchema);
  if (invalid) return invalid;
  const input = raw as LessonInput;
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true, slug: true },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");
  const guard = await assertCourseEditable(actorId, actorRole, lesson.courseId);
  if (!guard.ok) return guard;

  const contentHtml = input.contentHtml ? sanitizeLessonHtml(input.contentHtml) : null;
  const updated = await db.lesson.update({
    where: { id: lessonId },
    data: {
      title: input.title,
      type: input.type,
      status: input.status,
      isRequired: input.isRequired,
      isPreview: input.isPreview,
      durationMinutes: input.durationMinutes,
      contentHtml,
      videoUrl: input.videoUrl || null,
      audioUrl: input.audioUrl || null,
      embedUrl: input.embedUrl || null,
      sourceUrl: input.sourceUrl || null,
    },
    select: { id: true, slug: true },
  });
  return ok(updated);
}

export async function deleteLesson(
  actorId: string,
  actorRole: string,
  lessonId: string,
): Promise<ApiResult<{ id: string }>> {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");
  const guard = await assertCourseEditable(actorId, actorRole, lesson.courseId);
  if (!guard.ok) return guard;

  await db.lesson.delete({ where: { id: lessonId } });
  await writeAudit({
    actorId,
    action: "lesson.deleted",
    targetType: "course",
    targetId: lesson.courseId,
    metadata: { lessonId },
  });
  return ok({ id: lessonId });
}

export async function moveLesson(
  actorId: string,
  actorRole: string,
  lessonId: string,
  direction: "up" | "down",
): Promise<ApiResult<{ id: string }>> {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true, moduleId: true, order: true },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");
  const guard = await assertCourseEditable(actorId, actorRole, lesson.courseId);
  if (!guard.ok) return guard;

  const siblings = await db.lesson.findMany({
    where: { moduleId: lesson.moduleId },
    orderBy: { order: "asc" },
    select: { id: true, order: true },
  });
  const index = siblings.findIndex((l) => l.id === lessonId);
  const swapWith = direction === "up" ? siblings[index - 1] : siblings[index + 1];
  if (!swapWith) return ok({ id: lessonId });

  await db.$transaction([
    db.lesson.update({ where: { id: lesson.id }, data: { order: swapWith.order } }),
    db.lesson.update({ where: { id: swapWith.id }, data: { order: lesson.order } }),
  ]);
  return ok({ id: lessonId });
}

export async function duplicateLesson(
  actorId: string,
  actorRole: string,
  lessonId: string,
): Promise<ApiResult<{ id: string }>> {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    include: { attachments: { orderBy: { order: "asc" } }, quiz: { include: { questions: { include: { options: { orderBy: { order: "asc" } } }, orderBy: { order: "asc" } } } } },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");
  const guard = await assertCourseEditable(actorId, actorRole, lesson.courseId);
  if (!guard.ok) return guard;

  const slugBase = slugify(`${lesson.title}-copy`);
  let slug = slugBase;
  let n = 2;
  while (await db.lesson.findFirst({ where: { courseId: lesson.courseId, slug }, select: { id: true } })) {
    slug = `${slugBase}-${n++}`;
  }
  const last = await db.lesson.findFirst({ where: { moduleId: lesson.moduleId }, orderBy: { order: "desc" }, select: { order: true } });

  const created = await db.$transaction(async (tx) => {
    const copy = await tx.lesson.create({
      data: {
        courseId: lesson.courseId,
        moduleId: lesson.moduleId,
        slug,
        title: `${lesson.title} (copy)`,
        type: lesson.type,
        contentHtml: lesson.contentHtml,
        videoUrl: lesson.videoUrl,
        audioUrl: lesson.audioUrl,
        embedUrl: lesson.embedUrl,
        sourceUrl: lesson.sourceUrl,
        durationMinutes: lesson.durationMinutes,
        isRequired: lesson.isRequired,
        isPreview: lesson.isPreview,
        status: "DRAFT",
        order: (last?.order ?? -1) + 1,
      },
      select: { id: true },
    });

    if (lesson.attachments.length > 0) {
      await tx.lessonAttachment.createMany({
        data: lesson.attachments.map((a) => ({ lessonId: copy.id, title: a.title, url: a.url, order: a.order })),
      });
    }
    if (lesson.quiz) {
      const quiz = await tx.quiz.create({
        data: {
          courseId: lesson.courseId,
          lessonId: copy.id,
          title: lesson.quiz.title,
          instructions: lesson.quiz.instructions,
          passingScore: lesson.quiz.passingScore,
          timeLimitMinutes: lesson.quiz.timeLimitMinutes,
          attemptLimit: lesson.quiz.attemptLimit,
          randomizeQuestions: lesson.quiz.randomizeQuestions,
          randomizeOptions: lesson.quiz.randomizeOptions,
          showCorrectAnswers: lesson.quiz.showCorrectAnswers,
          published: false,
        },
        select: { id: true },
      });
      for (const q of lesson.quiz.questions) {
        const qCopy = await tx.quizQuestion.create({
          data: {
            quizId: quiz.id,
            type: q.type,
            prompt: q.prompt,
            points: q.points,
            order: q.order,
            explanation: q.explanation,
            numericAnswer: q.numericAnswer,
            numericTolerance: q.numericTolerance,
            gradingNotes: q.gradingNotes,
          },
          select: { id: true },
        });
        if (q.options.length > 0) {
          await tx.quizOption.createMany({
            data: q.options.map((o) => ({ questionId: qCopy.id, text: o.text, isCorrect: o.isCorrect, order: o.order })),
          });
        }
      }
    }
    return copy;
  });

  await writeAudit({ actorId, action: "lesson.duplicated", targetType: "course", targetId: lesson.courseId, metadata: { lessonId, newLessonId: created.id } });
  return ok(created);
}

export async function setLessonPrerequisite(
  actorId: string,
  actorRole: string,
  lessonId: string,
  prerequisiteLessonId: string | null,
): Promise<ApiResult<{ lessonId: string }>> {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");
  const guard = await assertCourseEditable(actorId, actorRole, lesson.courseId);
  if (!guard.ok) return guard;

  if (prerequisiteLessonId === null) {
    await db.lessonPrerequisite.deleteMany({ where: { lessonId } });
    return ok({ lessonId });
  }
  const prerequisite = await db.lesson.findUnique({
    where: { id: prerequisiteLessonId },
    select: { id: true, courseId: true },
  });
  if (!prerequisite || prerequisite.courseId !== lesson.courseId) {
    return fail("VALIDATION", "Prerequisite must be a lesson of the same course.");
  }
  if (prerequisite.id === lessonId) {
    return fail("VALIDATION", "A lesson cannot require itself.");
  }
  await db.lessonPrerequisite.upsert({
    where: {
      lessonId_prerequisiteLessonId: { lessonId, prerequisiteLessonId },
    },
    update: {},
    create: { lessonId, prerequisiteLessonId },
  });
  return ok({ lessonId });
}

// ---------------------------------------------------------------------------
// Attachments & quizzes
// ---------------------------------------------------------------------------

export async function addAttachment(
  actorId: string,
  actorRole: string,
  lessonId: string,
  raw: unknown,
): Promise<ApiResult<{ id: string }>> {
  const invalid = validate(raw, attachmentSchema);
  if (invalid) return invalid;
  const input = raw as { title: string; url: string };
  if (isManagedAttachmentUrl(input.url) && !parseManagedStorageKey(input.url)) {
    return fail("VALIDATION", "Invalid managed resource reference.");
  }
  if (!isManagedAttachmentUrl(input.url) && !isSafeExternalUrl(input.url)) {
    return fail("VALIDATION", "Only public HTTPS URLs or managed uploads are allowed.");
  }
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");
  const guard = await assertCourseEditable(actorId, actorRole, lesson.courseId);
  if (!guard.ok) return guard;

  const last = await db.lessonAttachment.findFirst({
    where: { lessonId },
    orderBy: { order: "desc" },
    select: { order: true },
  });
  const created = await db.lessonAttachment.create({
    data: { lessonId, title: input.title, url: input.url, order: (last?.order ?? -1) + 1 },
    select: { id: true },
  });
  await writeAudit({
    actorId,
    action: "course.attachment_added",
    targetType: "course",
    targetId: lesson.courseId,
    metadata: { lessonId, attachmentId: created.id, managed: isManagedAttachmentUrl(input.url) },
  });
  return ok(created);
}

/**
 * Validated private upload into the existing storage adapter. Ownership and
 * role checks run BEFORE any bytes are written; DB failures clean up bytes.
 */
export async function uploadLessonAttachment(
  actorId: string,
  actorRole: string,
  lessonId: string,
  input: { title: string; bytes: Uint8Array; mimeType: CourseResourceMimeType },
): Promise<ApiResult<{ id: string; courseId: string }>> {
  if (!courseMediaConfigured()) {
    return fail("PROVIDER_ERROR", "Private course storage is not configured on this deployment.");
  }
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true, courseId: true },
  });
  if (!lesson) return fail("NOT_FOUND", "Lesson not found.");
  const guard = await assertCourseEditable(actorId, actorRole, lesson.courseId);
  if (!guard.ok) return guard;

  const storageKey = buildCourseStorageKey(input.mimeType);
  await putCourseResource(storageKey, input.bytes, input.mimeType);
  try {
    const created = await addAttachment(actorId, actorRole, lessonId, {
      title: input.title,
      url: `managed://${storageKey}`,
    });
    if (!created.ok) {
      await removeCourseResource(storageKey);
      return created;
    }
    await writeAudit({
      actorId,
      action: "course.attachment_uploaded",
      targetType: "course",
      targetId: lesson.courseId,
      metadata: { lessonId, attachmentId: created.data.id, mimeType: input.mimeType, byteSize: input.bytes.byteLength },
    });
    return ok({ id: created.data.id, courseId: lesson.courseId });
  } catch (error) {
    await removeCourseResource(storageKey);
    throw error;
  }
}

export async function deleteAttachment(
  actorId: string,
  actorRole: string,
  attachmentId: string,
): Promise<ApiResult<{ id: string }>> {
  const attachment = await db.lessonAttachment.findUnique({
    where: { id: attachmentId },
    select: { id: true, url: true, lesson: { select: { courseId: true } } },
  });
  if (!attachment) return fail("NOT_FOUND", "Attachment not found.");
  const guard = await assertCourseEditable(actorId, actorRole, attachment.lesson.courseId);
  if (!guard.ok) return guard;
  await db.lessonAttachment.delete({ where: { id: attachmentId } });
  const storageKey = parseManagedStorageKey(attachment.url);
  if (storageKey) await removeCourseResource(storageKey);
  await writeAudit({
    actorId,
    action: "course.attachment_deleted",
    targetType: "course",
    targetId: attachment.lesson.courseId,
    metadata: { attachmentId, managed: Boolean(storageKey) },
  });
  return ok({ id: attachmentId });
}

export async function upsertQuiz(
  actorId: string,
  actorRole: string,
  courseId: string,
  lessonId: string | null,
  quizId: string | null,
  raw: unknown,
): Promise<ApiResult<{ id: string }>> {
  const invalid = validate(raw, quizSchema);
  if (invalid) return invalid;
  const input = raw as QuizInput;
  const guard = await assertCourseEditable(actorId, actorRole, courseId);
  if (!guard.ok) return guard;

  const data = {
    title: input.title,
    instructions: input.instructions || null,
    passingScore: input.passingScore,
    timeLimitMinutes: input.timeLimitMinutes ?? null,
    attemptLimit: input.attemptLimit ?? null,
    randomizeQuestions: input.randomizeQuestions,
    randomizeOptions: input.randomizeOptions,
    showCorrectAnswers: input.showCorrectAnswers,
    published: input.published,
  };

  if (quizId) {
    const existing = await db.quiz.findUnique({ where: { id: quizId }, select: { id: true, courseId: true } });
    if (!existing || existing.courseId !== courseId) return fail("NOT_FOUND", "Quiz not found.");
    const updated = await db.quiz.update({ where: { id: quizId }, data, select: { id: true } });
    return ok(updated);
  }

  const created = await db.quiz.create({
    data: { ...data, courseId, lessonId },
    select: { id: true },
  });
  return ok(created);
}

export async function upsertQuestion(
  actorId: string,
  actorRole: string,
  quizId: string,
  questionId: string | null,
  raw: unknown,
): Promise<ApiResult<{ id: string }>> {
  const invalid = validate(raw, questionSchema);
  if (invalid) return invalid;
  const input = raw as QuestionInput;

  const quiz = await db.quiz.findUnique({ where: { id: quizId }, select: { id: true, courseId: true } });
  if (!quiz) return fail("NOT_FOUND", "Quiz not found.");
  const guard = await assertCourseEditable(actorId, actorRole, quiz.courseId);
  if (!guard.ok) return guard;

  if (input.type === "TRUE_FALSE" && input.options) {
    if (input.options.length !== 2) {
      return fail("VALIDATION", "True/false questions need exactly two options.", {
        options: ["Exactly two options (e.g. True / False)"],
      });
    }
  }
  if (["SINGLE_CHOICE", "MULTIPLE_CHOICE"].includes(input.type)) {
    const count = input.options?.length ?? 0;
    if (count < 2) {
      return fail("VALIDATION", "Choice questions need at least two options.", {
        options: ["At least two options"],
      });
    }
    const correctCount = input.options?.filter((o) => o.isCorrect).length ?? 0;
    if (correctCount < 1) {
      return fail("VALIDATION", "Mark at least one correct option.", {
        options: ["Mark the correct option(s)"],
      });
    }
    if (input.type === "SINGLE_CHOICE" && correctCount !== 1) {
      return fail("VALIDATION", "Single-choice questions need exactly one correct option.", {
        options: ["Mark exactly one correct option"],
      });
    }
    if (input.type === "MULTIPLE_CHOICE" && correctCount === count) {
      return fail("VALIDATION", "Multiple-choice questions need at least one incorrect option.", {
        options: ["Leave at least one option unmarked"],
      });
    }
  }
  if (input.type === "NUMERICAL" && input.numericAnswer === undefined) {
    return fail("VALIDATION", "Numerical questions need an expected answer.", {
      numericAnswer: ["Expected answer required"],
    });
  }

  const optionData = (input.options ?? []).map((o, index) => ({
    text: o.text,
    isCorrect: o.isCorrect,
    order: index,
  }));

  const data = {
    type: input.type,
    prompt: input.prompt,
    points: input.points,
    explanation: input.explanation || null,
    numericAnswer: input.numericAnswer ?? null,
    numericTolerance: input.numericTolerance ?? null,
    gradingNotes: input.gradingNotes || null,
  };

  if (questionId) {
    const existing = await db.quizQuestion.findUnique({
      where: { id: questionId },
      select: { id: true, quizId: true },
    });
    if (!existing || existing.quizId !== quizId) return fail("NOT_FOUND", "Question not found.");
    await db.$transaction(async (tx) => {
      await tx.quizOption.deleteMany({ where: { questionId } });
      const updated = await tx.quizQuestion.update({ where: { id: questionId }, data, select: { id: true } });
      if (optionData.length > 0) {
        await tx.quizOption.createMany({ data: optionData.map((o) => ({ ...o, questionId })) });
      }
      return updated;
    });
    return ok({ id: questionId });
  }

  const last = await db.quizQuestion.findFirst({
    where: { quizId },
    orderBy: { order: "desc" },
    select: { order: true },
  });
  const created = await db.$transaction(async (tx) => {
    const question = await tx.quizQuestion.create({
      data: { ...data, quizId, order: (last?.order ?? -1) + 1 },
      select: { id: true },
    });
    if (optionData.length > 0) {
      await tx.quizOption.createMany({ data: optionData.map((o) => ({ ...o, questionId: question.id })) });
    }
    return question;
  });
  return ok(created);
}

export async function deleteQuestion(
  actorId: string,
  actorRole: string,
  questionId: string,
): Promise<ApiResult<{ id: string }>> {
  const question = await db.quizQuestion.findUnique({
    where: { id: questionId },
    select: { id: true, quiz: { select: { courseId: true } } },
  });
  if (!question) return fail("NOT_FOUND", "Question not found.");
  const guard = await assertCourseEditable(actorId, actorRole, question.quiz.courseId);
  if (!guard.ok) return guard;
  await db.quizQuestion.delete({ where: { id: questionId } });
  return ok({ id: questionId });
}

// ---------------------------------------------------------------------------
// Enrollment
// ---------------------------------------------------------------------------

export async function enrollInCourse(
  userId: string,
  slug: string,
): Promise<ApiResult<{ enrollmentId: string; courseId: string }>> {
  const course = await db.course.findUnique({
    where: { slug },
    select: { id: true, status: true, access: true, title: true },
  });
  if (!course) return fail("NOT_FOUND", "Course not found.");
  if (course.status !== "PUBLISHED") {
    return fail("FORBIDDEN", "This course is not open for enrollment yet.");
  }
  if (course.access === "PREMIUM") {
    const { hasPremiumCourseAccess } = await import("@/modules/billing/entitlements");
    const entitled = await hasPremiumCourseAccess(userId);
    if (!entitled) {
      return fail(
        "PAYMENT_REQUIRED",
        "This course is part of the Pro membership. Subscribe on the pricing page to unlock it — free preview lessons stay open without a subscription.",
      );
    }
  }

  const existing = await db.courseEnrollment.findUnique({
    where: { userId_courseId: { userId, courseId: course.id } },
    select: { id: true, status: true },
  });
  if (existing) {
    if (existing.status === "CANCELLED") {
      const reactivated = await db.courseEnrollment.update({
        where: { id: existing.id },
        data: { status: "ACTIVE" },
        select: { id: true },
      });
      return ok({ enrollmentId: reactivated.id, courseId: course.id });
    }
    return ok({ enrollmentId: existing.id, courseId: course.id });
  }

  const enrollment = await db.courseEnrollment.create({
    data: { userId, courseId: course.id, status: "ACTIVE" },
    select: { id: true },
  });

  const { recordActivity } = await import("@/lib/activity");
  const { createNotification } = await import("@/lib/notifications");
  await recordActivity({
    userId,
    activityType: "COURSE_ENROLLED",
    description: `Enrolled in ${course.title}`,
    relatedEntityId: course.id,
  });
  await createNotification({
    userId,
    type: "COURSE_ENROLLMENT",
    title: "Enrolled successfully",
    message: `You are enrolled in “${course.title}”. Open the first lesson whenever you are ready.`,
    actionUrl: `/learn/${slug}`,
  });

  return ok({ enrollmentId: enrollment.id, courseId: course.id });
}
