import "server-only";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { hasPermission } from "@/modules/auth/roles";
import { resolveCourseAccess } from "@/modules/courses/access";
import { awardXp } from "@/modules/learning/xp";
import type { SessionUser } from "@/types/auth";
import type {
  LearningPath, LearningPathItem, LearningPathItemKind, LearningPathStage, PathEnrollmentVia, Prisma,
} from "@prisma/client";

/**
 * Phase 12 learning path engine (extends the Phase 04 LearningPath model).
 *
 * - Stages are strictly sequential: a stage is unlocked when every REQUIRED
 *   item of the previous stage is complete. Locked stages explain their
 *   prerequisite; the roadmap never unlocks paid content — premium items keep
 *   their normal entitlement gates.
 * - Progress is always COMPUTED from source records (CourseEnrollment,
 *   LessonProgress, passed QuizAttempt, qualifying StudySession time) — there
 *   is no cached per-item progress that can drift or be destroyed by edits.
 * - Published paths support safe updates: student progress lives in the
 *   source records, so curriculum edits never erase it; structural changes
 *   bump `publishedRevision` and are audited.
 */

export type LearningResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT"; message: string };

export const MAX_STAGES = 12;
export const MAX_ITEMS_PER_STAGE = 20;

async function isLearningManager(actor: SessionUser): Promise<boolean> {
  return hasPermission(actor as never, "learning-paths:manage");
}

async function writeLearningAudit(input: {
  actor: SessionUser;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Prisma.InputJsonValue;
}): Promise<void> {
  await writeAudit({
    actorId: input.actor.id,
    actorEmail: input.actor.email,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId ?? undefined,
    metadata: input.metadata,
  }).catch(() => undefined);
}

// --- Admin: path CRUD ---------------------------------------------------------

export interface PathInput {
  title: string;
  slug: string;
  description: string;
  order?: number;
}

export async function createPath(actor: SessionUser, input: PathInput): Promise<LearningResult<{ id: string; slug: string }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) return { ok: false, code: "VALIDATION", message: "Slug must be 3-61 lowercase letters, numbers or dashes." };
  if (input.title.trim().length < 5 || input.title.trim().length > 120) return { ok: false, code: "VALIDATION", message: "Title must be 5-120 characters." };
  if (input.description.trim().length < 20) return { ok: false, code: "VALIDATION", message: "Description must be at least 20 characters." };
  const clash = await db.learningPath.findUnique({ where: { slug }, select: { id: true } });
  if (clash) return { ok: false, code: "CONFLICT", message: "That slug is already in use." };
  const path = await db.learningPath.create({
    data: {
      slug,
      title: input.title.trim(),
      description: input.description.trim(),
      order: input.order ?? 100,
    },
    select: { id: true, slug: true },
  });
  await writeLearningAudit({ actor, action: "learning.path.create", targetType: "learningPath", targetId: path.id, metadata: { slug } });
  return { ok: true, data: path };
}

export async function updatePath(actor: SessionUser, input: { id: string } & Partial<PathInput>): Promise<LearningResult<{ id: string }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const path = await db.learningPath.findUnique({ where: { id: input.id }, select: { id: true, slug: true } });
  if (!path) return { ok: false, code: "NOT_FOUND", message: "Path not found." };
  if (input.slug && input.slug !== path.slug) {
    const clash = await db.learningPath.findUnique({ where: { slug: input.slug }, select: { id: true } });
    if (clash) return { ok: false, code: "CONFLICT", message: "That slug is already in use." };
  }
  await db.learningPath.update({
    where: { id: path.id },
    data: {
      ...(input.title ? { title: input.title.trim() } : {}),
      ...(input.slug ? { slug: input.slug.trim().toLowerCase() } : {}),
      ...(input.description ? { description: input.description.trim() } : {}),
      ...(input.order !== undefined ? { order: input.order } : {}),
    },
    select: { id: true },
  });
  await writeLearningAudit({ actor, action: "learning.path.update", targetType: "learningPath", targetId: path.id });
  return { ok: true, data: { id: path.id } };
}

export async function setPathStatus(
  actor: SessionUser,
  pathId: string,
  action: "publish" | "archive",
): Promise<LearningResult<{ id: string }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const path = await db.learningPath.findUnique({
    where: { id: pathId },
    include: { stages: { include: { items: { select: { id: true, isRequired: true, kind: true, courseId: true, quizId: true, lessonId: true, minStudySeconds: true, anchorCourseId: true } } } } },
  });
  if (!path) return { ok: false, code: "NOT_FOUND", message: "Path not found." };

  if (action === "publish") {
    // A publishable path needs at least one stage with at least one item.
    const totalItems = path.stages.reduce((count, stage) => count + stage.items.length, 0);
    if (path.stages.length === 0 || totalItems === 0) {
      return { ok: false, code: "VALIDATION", message: "Add at least one stage with one item before publishing." };
    }
    // Validate item references point at real content.
    for (const item of path.stages.flatMap((stage) => stage.items)) {
      if (item.kind === "COURSE" && !item.courseId) return { ok: false, code: "VALIDATION", message: "A course item is missing its course." };
      if (item.kind === "LESSON" && !item.lessonId) return { ok: false, code: "VALIDATION", message: "A lesson item is missing its lesson." };
      if (item.kind === "QUIZ" && !item.quizId) return { ok: false, code: "VALIDATION", message: "A quiz item is missing its quiz." };
      if (item.kind === "ACTIVITY" && (!item.minStudySeconds || !item.anchorCourseId)) {
        return { ok: false, code: "VALIDATION", message: "Activity items need a minimum study time and an anchor course." };
      }
    }
  }
  const updated = await db.learningPath.update({
    where: { id: pathId },
    data: {
      published: action === "publish",
      ...(action === "publish" ? { publishedRevision: { increment: 1 } } : {}),
    },
    select: { id: true },
  });
  await writeLearningAudit({
    actor,
    action: action === "publish" ? "learning.path.publish" : "learning.path.archive",
    targetType: "learningPath",
    targetId: pathId,
  });
  return { ok: true, data: { id: updated.id } };
}

// --- Admin: stages & items ------------------------------------------------------

export async function createStage(
  actor: SessionUser,
  input: { pathId: string; title: string; description?: string },
): Promise<LearningResult<{ id: string }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const path = await db.learningPath.findUnique({ where: { id: input.pathId }, select: { id: true } });
  if (!path) return { ok: false, code: "NOT_FOUND", message: "Path not found." };
  if (input.title.trim().length < 3 || input.title.trim().length > 100) {
    return { ok: false, code: "VALIDATION", message: "Stage title must be 3-100 characters." };
  }
  const count = await db.learningPathStage.count({ where: { pathId: input.pathId } });
  if (count >= MAX_STAGES) return { ok: false, code: "VALIDATION", message: `Paths are limited to ${MAX_STAGES} stages.` };
  const stage = await db.learningPathStage.create({
    data: {
      pathId: input.pathId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      order: count, // appended at the end
    },
    select: { id: true },
  });
  await db.learningPath.update({ where: { id: input.pathId }, data: { publishedRevision: { increment: 1 } } }).catch(() => undefined);
  await writeLearningAudit({ actor, action: "learning.path.stage.create", targetType: "learningPathStage", targetId: stage.id });
  return { ok: true, data: { id: stage.id } };
}

export async function reorderStages(actor: SessionUser, pathId: string, stageIds: string[]): Promise<LearningResult<{ reordered: number }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const stages = await db.learningPathStage.findMany({ where: { pathId, id: { in: stageIds } }, select: { id: true } });
  if (stages.length !== stageIds.length) return { ok: false, code: "VALIDATION", message: "Some stages do not belong to this path." };
  await db.$transaction(stageIds.map((stageId, index) =>
    db.learningPathStage.update({ where: { id: stageId }, data: { order: index } }),
  ));
  await writeLearningAudit({ actor, action: "learning.path.stages.reorder", targetType: "learningPath", targetId: pathId });
  return { ok: true, data: { reordered: stageIds.length } };
}

export interface ItemInput {
  stageId: string;
  kind: LearningPathItemKind;
  courseId?: string | null;
  lessonId?: string | null;
  quizId?: string | null;
  title?: string | null;
  minStudySeconds?: number | null;
  anchorCourseId?: string | null;
  isRequired?: boolean;
  estimatedMinutes?: number | null;
}

export async function addItem(actor: SessionUser, input: ItemInput): Promise<LearningResult<{ id: string }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const stage = await db.learningPathStage.findUnique({
    where: { id: input.stageId },
    include: { items: { select: { id: true } }, path: { select: { id: true } } },
  });
  if (!stage) return { ok: false, code: "NOT_FOUND", message: "Stage not found." };
  if (stage.items.length >= MAX_ITEMS_PER_STAGE) {
    return { ok: false, code: "VALIDATION", message: `Stages are limited to ${MAX_ITEMS_PER_STAGE} items.` };
  }
  if (input.kind === "COURSE") {
    if (!input.courseId) return { ok: false, code: "VALIDATION", message: "Course items need a course." };
    const course = await db.course.findUnique({ where: { id: input.courseId }, select: { id: true } });
    if (!course) return { ok: false, code: "VALIDATION", message: "Course not found." };
  } else if (input.kind === "LESSON") {
    if (!input.lessonId) return { ok: false, code: "VALIDATION", message: "Lesson items need a lesson." };
    const lesson = await db.lesson.findUnique({ where: { id: input.lessonId }, select: { id: true } });
    if (!lesson) return { ok: false, code: "VALIDATION", message: "Lesson not found." };
  } else if (input.kind === "QUIZ") {
    if (!input.quizId) return { ok: false, code: "VALIDATION", message: "Quiz items need a quiz." };
    const quiz = await db.quiz.findUnique({ where: { id: input.quizId }, select: { id: true } });
    if (!quiz) return { ok: false, code: "VALIDATION", message: "Quiz not found." };
  } else if (input.kind === "ACTIVITY") {
    if (!input.minStudySeconds || input.minStudySeconds < 60 || input.minStudySeconds > 14_400) {
      return { ok: false, code: "VALIDATION", message: "Activity items need 1-240 minutes of qualifying study time." };
    }
    if (!input.anchorCourseId) return { ok: false, code: "VALIDATION", message: "Activity items need an anchor course for the study session." };
    if (!input.title || input.title.trim().length < 3) return { ok: false, code: "VALIDATION", message: "Activity items need a title." };
  }
  const item = await db.learningPathItem.create({
    data: {
      stageId: input.stageId,
      kind: input.kind,
      courseId: input.courseId ?? null,
      lessonId: input.lessonId ?? null,
      quizId: input.quizId ?? null,
      title: input.title?.trim() || null,
      minStudySeconds: input.kind === "ACTIVITY" ? input.minStudySeconds ?? null : null,
      anchorCourseId: input.kind === "ACTIVITY" ? input.anchorCourseId ?? null : null,
      isRequired: input.isRequired ?? true,
      estimatedMinutes: input.estimatedMinutes ?? null,
      order: stage.items.length,
    },
    select: { id: true },
  });
  await db.learningPath.update({ where: { id: stage.path.id }, data: { publishedRevision: { increment: 1 } } }).catch(() => undefined);
  await writeLearningAudit({ actor, action: "learning.path.item.add", targetType: "learningPathItem", targetId: item.id, metadata: { kind: input.kind } });
  return { ok: true, data: { id: item.id } };
}

export async function removeItem(actor: SessionUser, itemId: string): Promise<LearningResult<{ id: string }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const item = await db.learningPathItem.findUnique({ where: { id: itemId }, select: { id: true, stageId: true } });
  if (!item) return { ok: false, code: "NOT_FOUND", message: "Item not found." };
  const siblings = await db.learningPathItem.findMany({
    where: { stageId: item.stageId, id: { not: itemId } },
    orderBy: { order: "asc" },
    select: { id: true },
  });
  await db.$transaction([
    db.learningPathItem.delete({ where: { id: itemId } }),
    ...siblings.map((sibling, index) => db.learningPathItem.update({ where: { id: sibling.id }, data: { order: index } })),
  ]);
  await writeLearningAudit({ actor, action: "learning.path.item.remove", targetType: "learningPathItem", targetId: itemId });
  return { ok: true, data: { id: itemId } };
}

export async function setItemRequired(actor: SessionUser, itemId: string, isRequired: boolean): Promise<LearningResult<{ id: string }>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const item = await db.learningPathItem.update({ where: { id: itemId }, data: { isRequired }, select: { id: true } });
  await writeLearningAudit({ actor, action: "learning.path.item.update", targetType: "learningPathItem", targetId: itemId, metadata: { isRequired } });
  return { ok: true, data: { id: item.id } };
}

// --- Student: enrollment ---------------------------------------------------------

export async function enrollInPath(
  actor: SessionUser,
  pathId: string,
  via: PathEnrollmentVia = "SELF",
): Promise<LearningResult<{ enrolled: boolean }>> {
  if (via === "SELF" && actor.id === undefined) return { ok: false, code: "FORBIDDEN", message: "Authentication required." };
  const path = await db.learningPath.findUnique({ where: { id: pathId }, select: { id: true, published: true, slug: true } });
  if (!path) return { ok: false, code: "NOT_FOUND", message: "Path not found." };
  if (!path.published) {
    if (via !== "ADMIN") return { ok: false, code: "CONFLICT", message: "This learning path is not published yet." };
  }
  const existing = await db.learningPathEnrollment.findUnique({
    where: { userId_pathId: { userId: actor.id, pathId } },
    select: { id: true, status: true },
  });
  if (existing && existing.status === "ACTIVE") {
    return { ok: false, code: "CONFLICT", message: "You are already enrolled in this learning path." };
  }
  await db.learningPathEnrollment.upsert({
    where: { userId_pathId: { userId: actor.id, pathId } },
    create: { userId: actor.id, pathId, via },
    update: { status: "ACTIVE", via, completedAt: null },
    select: { id: true },
  });
  await writeLearningAudit({ actor, action: "learning.path.enroll", targetType: "learningPath", targetId: pathId, metadata: { via } });
  return { ok: true, data: { enrolled: true } };
}

export async function withdrawFromPath(actor: SessionUser, pathId: string): Promise<LearningResult<{ withdrawn: boolean }>> {
  const existing = await db.learningPathEnrollment.findUnique({
    where: { userId_pathId: { userId: actor.id, pathId } },
    select: { id: true, status: true },
  });
  if (!existing || existing.status !== "ACTIVE") return { ok: false, code: "NOT_FOUND", message: "You are not enrolled in this path." };
  await db.learningPathEnrollment.update({ where: { id: existing.id }, data: { status: "WITHDRAWN", completedAt: null } });
  return { ok: true, data: { withdrawn: true } };
}

// --- Progress computation ---------------------------------------------------------

export interface ItemProgress {
  item: Pick<LearningPathItem, "id" | "kind" | "title" | "isRequired" | "order" | "courseId" | "lessonId" | "quizId" | "estimatedMinutes" | "minStudySeconds" | "anchorCourseId">;
  complete: boolean;
  detail: string;
  href: string | null;
  /** For course items: whether the student's entitlements allow opening it. */
  locked: boolean;
  lockedReason: string | null;
}

export interface StageProgress {
  stage: Pick<LearningPathStage, "id" | "title" | "description" | "order">;
  items: ItemProgress[];
  requiredTotal: number;
  requiredDone: number;
  status: "LOCKED" | "IN_PROGRESS" | "COMPLETED";
  lockedReason: string | null;
}

export interface PathProgressView {
  path: Pick<LearningPath, "id" | "slug" | "title" | "description" | "published">;
  enrollment: { id: string; status: string; enrolledAt: Date; via: string } | null;
  stages: StageProgress[];
  percent: number;
  completed: boolean;
  nextItem: ItemProgress | null;
}

/**
 * Computes the full roadmap view for a student from real records only.
 * When `enrolled` is false the stages still render (as preview) without
 * completion state.
 */
export async function getPathProgress(actor: SessionUser, pathId: string): Promise<LearningResult<PathProgressView>> {
  const path = await db.learningPath.findUnique({
    where: { id: pathId },
    include: {
      stages: {
        orderBy: { order: "asc" },
        include: {
          items: {
            orderBy: { order: "asc" },
            include: {
              course: { select: { id: true, slug: true, title: true, access: true } },
              lesson: { select: { id: true, title: true, courseId: true, course: { select: { id: true, slug: true } } } },
              quiz: { select: { id: true, title: true, courseId: true, lessonId: true } },
            },
          },
        },
      },
      enrollments: { where: { userId: actor.id }, select: { id: true, status: true, enrolledAt: true, via: true } },
    },
  });
  if (!path) return { ok: false, code: "NOT_FOUND", message: "Path not found." };
  if (!path.published && !hasPermission(actor as never, "learning-paths:manage")) {
    return { ok: false, code: "NOT_FOUND", message: "Path not found." };
  }

  const enrollment = path.enrollments.find((row) => row.status === "ACTIVE") ?? null;
  const enrolledAt = enrollment?.enrolledAt ?? null;

  // Bulk-load source records for this user (avoid N+1).
  const courseIds = path.stages.flatMap((stage) => stage.items.filter((item) => item.kind === "COURSE" && item.courseId).map((item) => item.courseId!));
  const lessonIds = path.stages.flatMap((stage) => stage.items.filter((item) => item.kind === "LESSON" && item.lessonId).map((item) => item.lessonId!));
  const quizIds = path.stages.flatMap((stage) => stage.items.filter((item) => item.kind === "QUIZ" && item.quizId).map((item) => item.quizId!));

  const [enrollments, lessonProgress, passedQuizzes, studyAggregates] = await Promise.all([
    courseIds.length > 0
      ? db.courseEnrollment.findMany({ where: { userId: actor.id, courseId: { in: courseIds } }, select: { courseId: true, status: true, progress: true, completedAt: true } })
      : Promise.resolve([]),
    lessonIds.length > 0
      ? db.lessonProgress.findMany({ where: { userId: actor.id, lessonId: { in: lessonIds }, status: "COMPLETED" }, select: { lessonId: true } })
      : Promise.resolve([]),
    quizIds.length > 0
      ? db.quizAttempt.findMany({ where: { userId: actor.id, quizId: { in: quizIds }, passed: true }, select: { quizId: true, submittedAt: true }, distinct: ["quizId"], orderBy: { submittedAt: "desc" } })
      : Promise.resolve([]),
    db.studySession.groupBy({
      by: ["relatedCourseId"],
      where: {
        userId: actor.id,
        relatedCourseId: { not: null },
        ...(enrolledAt ? { startedAt: { gte: enrolledAt } } : {}),
      },
      _sum: { durationSeconds: true },
    }),
  ]);

  const enrollmentByCourse = new Map(enrollments.map((row) => [row.courseId, row]));
  const completedLessons = new Set(lessonProgress.map((row) => row.lessonId));
  const passedQuizSet = new Set(passedQuizzes.map((row) => row.quizId));
  const studySecondsByCourse = new Map(studyAggregates.map((row) => [row.relatedCourseId, row._sum.durationSeconds ?? 0]));

  // Slug lookups for deep links (single batched query set).
  const allCourseIds = [...new Set([...courseIds, ...quizIds.flatMap((quizId) => quizIds.length ? [] : [])])];
  void allCourseIds;
  const quizRows = quizIds.length > 0 ? await db.quiz.findMany({ where: { id: { in: quizIds } }, select: { id: true, courseId: true, lessonId: true } }) : [];
  const relatedCourseIds = [...new Set([
    ...quizRows.filter((quiz) => !quiz.lessonId).map((quiz) => quiz.courseId),
    ...path.stages.flatMap((stage) => stage.items.filter((item) => item.kind === "ACTIVITY" && item.anchorCourseId).map((item) => item.anchorCourseId!)),
  ])];
  const lessonRows = lessonIds.length > 0 ? await db.lesson.findMany({ where: { id: { in: lessonIds } }, select: { id: true, course: { select: { slug: true } } } }) : [];
  const lessonHrefByLessonId = new Map(lessonRows.map((lesson) => [lesson.id, lesson.course.slug]));
  const [quizCourseSlugs, activityCourseSlugs] = await Promise.all([
    relatedCourseIds.length > 0 ? db.course.findMany({ where: { id: { in: relatedCourseIds } }, select: { id: true, slug: true } }) : Promise.resolve([]),
    Promise.resolve(null),
  ]);
  void activityCourseSlugs;
  const slugById = new Map(quizCourseSlugs.map((course) => [course.id, course.slug]));
  const quizById = new Map(quizRows.map((quiz) => [quiz.id, quiz]));

  const stages: StageProgress[] = [];
  let previousStageComplete = true;
  let requiredDone = 0;
  let requiredTotal = 0;
  let nextItem: ItemProgress | null = null;

  for (const stage of path.stages) {
    const items: ItemProgress[] = [];
    let stageRequiredTotal = 0;
    let stageRequiredDone = 0;

    for (const item of stage.items) {
      let complete = false;
      let detail = "";
      let href: string | null = null;
      let locked = false;
      let lockedReason: string | null = null;

      if (item.kind === "COURSE" && item.course) {
        const row = enrollmentByCourse.get(item.courseId!);
        complete = Boolean(row?.completedAt && row.status === "COMPLETED");
        detail = row ? (complete ? "Course completed" : `Course in progress — ${row.progress}%`) : "Not enrolled yet";
        href = `/academy/${item.course.slug}`;
        if (!complete) {
          const access = await resolveCourseAccess(actor, item.courseId!);
          locked = !access.allowed;
          lockedReason = locked ? (item.course.access === "PREMIUM" ? "Requires enrollment or an active paid membership." : "Enrollment required.") : null;
        }
      } else if (item.kind === "LESSON" && item.lesson) {
        complete = completedLessons.has(item.lessonId!);
        detail = complete ? "Lesson completed" : "Lesson not completed yet";
        href = `/learn/${item.lesson.course.slug}/${item.lessonId}`;
        if (!complete) {
          const access = await resolveCourseAccess(actor, item.lesson.courseId);
          locked = !access.allowed;
          lockedReason = locked ? "Enroll in the lesson's course first." : null;
        }
      } else if (item.kind === "QUIZ" && item.quiz) {
        complete = passedQuizSet.has(item.quizId!);
        detail = complete ? "Quiz passed" : "Quiz not passed yet";
        const quizRow = quizById.get(item.quizId!);
        const targetSlug = quizRow
          ? (quizRow.lessonId
            ? lessonHrefByLessonId.get(quizRow.lessonId) ?? ""
            : slugById.get(quizRow.courseId) ?? "")
          : "";
        href = quizRow?.lessonId ? `/learn/${targetSlug}/${quizRow.lessonId}` : `/academy/${targetSlug}`;
        if (!complete) {
          const access = await resolveCourseAccess(actor, item.quiz.courseId);
          locked = !access.allowed;
          lockedReason = locked ? "This quiz belongs to a course you cannot access yet." : null;
        }
      } else if (item.kind === "ACTIVITY") {
        const seconds = studySecondsByCourse.get(item.anchorCourseId ?? "") ?? 0;
        complete = seconds >= (item.minStudySeconds ?? 0);
        detail = complete ? "Study activity complete" : `Qualifying study time: ${Math.floor(seconds / 60)} / ${Math.floor((item.minStudySeconds ?? 0) / 60)} minutes`;
        href = item.anchorCourseId ? `/academy/${slugById.get(item.anchorCourseId) ?? ""}` : null;
      }

      if (item.isRequired) {
        stageRequiredTotal += 1;
        if (complete) stageRequiredDone += 1;
      }
      items.push({ item, complete, detail, href, locked, lockedReason });
    }

    const stageComplete = stageRequiredTotal > 0 && stageRequiredDone === stageRequiredTotal;
    const stageStatus: StageProgress["status"] =
      !previousStageComplete && stage.order > 0 ? "LOCKED" : stageComplete ? "COMPLETED" : "IN_PROGRESS";
    const lockedReason = stageStatus === "LOCKED"
      ? `Complete all required items in “${path.stages[stage.order - 1]?.title ?? "the previous stage"}” to unlock this stage.`
      : null;

    for (const item of items) {
      if (item.item.isRequired) {
        requiredTotal += 1;
        if (item.complete) requiredDone += 1;
      }
      if (!nextItem && !item.complete && stageStatus !== "LOCKED" && item.item.isRequired) {
        nextItem = item;
      }
    }

    stages.push({ stage, items, requiredTotal: stageRequiredTotal, requiredDone: stageRequiredDone, status: stageStatus, lockedReason });
    previousStageComplete = stageComplete;
  }

  const percent = requiredTotal === 0 ? 0 : Math.round((requiredDone / requiredTotal) * 100);
  const completed = enrollment !== null && requiredTotal > 0 && requiredDone === requiredTotal;

  // Milestone + completion XP (idempotent).
  if (enrollment) {
    for (const stage of stages) {
      if (stage.status === "COMPLETED") {
        await awardXp({ userId: actor.id, eventType: "PATH_STAGE_COMPLETED", sourceType: "learningPathStage", sourceId: stage.stage.id, reason: `Completed stage “${stage.stage.title}”` });
      }
    }
    if (completed) {
      await awardXp({ userId: actor.id, eventType: "PATH_COMPLETED", sourceType: "learningPath", sourceId: path.id, reason: `Completed learning path “${path.title}”` });
      await db.learningPathEnrollment.update({ where: { id: enrollment.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    }
  }

  return {
    ok: true,
    data: {
      path: { id: path.id, slug: path.slug, title: path.title, description: path.description, published: path.published },
      enrollment: enrollment ? { id: enrollment.id, status: enrollment.status, enrolledAt: enrollment.enrolledAt, via: enrollment.via } : null,
      stages,
      percent,
      completed,
      nextItem,
    },
  };
}

/** Published paths list (roadmap catalog). */
export async function listPublishedPaths(): Promise<{ id: string; slug: string; title: string; description: string; stageCount: number; itemCount: number; estimatedMinutes: number | null }[]> {
  const paths = await db.learningPath.findMany({
    where: { published: true },
    include: {
      stages: { include: { items: { select: { id: true, estimatedMinutes: true } } } },
      enrollments: { select: { id: true } },
    },
    orderBy: { order: "asc" },
    take: 50,
  });
  return paths.map((path) => ({
    id: path.id,
    slug: path.slug,
    title: path.title,
    description: path.description,
    stageCount: path.stages.length,
    itemCount: path.stages.reduce((count, stage) => count + stage.items.length, 0),
    estimatedMinutes: null,
  }));
}

/** Admin path detail (stages + items). */
export async function getPathForAdmin(actor: SessionUser, pathId: string): Promise<LearningResult<{
  path: LearningPath;
  stages: (LearningPathStage & { items: LearningPathItem[] })[];
  enrollmentCount: number;
}>> {
  if (!(await isLearningManager(actor))) return { ok: false, code: "FORBIDDEN", message: "Learning-path management required." };
  const path = await db.learningPath.findUnique({
    where: { id: pathId },
    include: {
      stages: { orderBy: { order: "asc" }, include: { items: { orderBy: { order: "asc" } } } },
      enrollments: { select: { id: true } },
    },
  });
  if (!path) return { ok: false, code: "NOT_FOUND", message: "Path not found." };
  const { enrollments, ...rest } = path;
  return { ok: true, data: { path: rest, stages: path.stages, enrollmentCount: enrollments.length } };
}
