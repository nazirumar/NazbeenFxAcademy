import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleCheck, Circle, Lock, FlaskConical, ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { resolveLessonAccess } from "@/modules/courses/access";
import { startLesson } from "@/modules/courses/progress";
import { getCourseLessonSequence } from "@/modules/courses/progress";
import { CompleteLessonButton, EnrollButton } from "@/components/courses/student-actions";
import { LessonMedia, LessonTypeIcon } from "@/components/courses/lesson-media";
import { QuizPlayer } from "@/components/courses/quiz-player";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { sanitizeLessonHtml } from "@/lib/sanitize";

/**
 * /learn/[courseSlug]/[lessonSlug] — the lesson player.
 *
 * Access (course status, enrollment, premium preview rules, prerequisites)
 * is resolved server-side via the centralized access service. Lesson start
 * is recorded on view; completion is a separate, explicit action.
 */
export default async function LessonPlayerPage(
  props: PageProps<"/learn/[courseSlug]/[lessonSlug]">,
) {
  const { courseSlug, lessonSlug } = await props.params;
  const user = await requireAuthenticatedUser(`/learn/${courseSlug}`);

  const course = await db.course.findUnique({
    where: { slug: courseSlug },
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      access: true,
      isSample: true,
      categoryId: true,
      category: { select: { name: true } },
      difficulty: true,
      estimatedDurationHours: true,
      objectives: true,
    },
  });
  if (!course) notFound();

  const lesson = await db.lesson.findUnique({
    where: { courseId_slug: { courseId: course.id, slug: lessonSlug } },
    select: {
      id: true,
      title: true,
      type: true,
      contentHtml: true,
      videoUrl: true,
      audioUrl: true,
      embedUrl: true,
      sourceUrl: true,
      durationMinutes: true,
      status: true,
      isPreview: true,
      isRequired: true,
      moduleId: true,
      attachments: { orderBy: { order: "asc" }, select: { id: true, title: true } },
      quiz: {
        select: {
          id: true,
          title: true,
          instructions: true,
          attemptLimit: true,
          passingScore: true,
          published: true,
        },
      },
    },
  });
  if (!lesson) notFound();

  const isManager = ["ADMIN", "SUPER_ADMIN", "INSTRUCTOR", "MODERATOR"].includes(user.role);

  const sequence = await getCourseLessonSequence(course.id);
  const lessonIndex = sequence.findIndex((l) => l.id === lesson.id);
  if (lessonIndex === -1) notFound();

  const enrollment = await db.courseEnrollment.findUnique({
    where: { userId_courseId: { userId: user.id, courseId: course.id } },
    select: { id: true, progress: true, lastLessonId: true, status: true },
  });
  const enrolled = Boolean(enrollment && (enrollment.status === "ACTIVE" || enrollment.status === "COMPLETED"));

  const completions = enrolled
    ? await db.lessonProgress.findMany({
        where: { userId: user.id, lessonId: { in: sequence.map((l) => l.id) }, status: "COMPLETED" },
        select: { lessonId: true },
      })
    : [];
  const completedSet = new Set(completions.map((c) => c.lessonId));
  const currentProgress = enrolled
    ? await db.lessonProgress.findUnique({
        where: { userId_lessonId: { userId: user.id, lessonId: lesson.id } },
        select: { playbackSeconds: true },
      })
    : null;

  // Prerequisite locks (only meaningful for enrolled students).
  const lockMap = new Map<string, boolean>();
  for (const item of sequence) {
    const missing = item.prerequisites.some((p) => !completedSet.has(p.prerequisiteLessonId));
    lockMap.set(item.id, enrolled ? missing : false);
  }

  const lessonAccess = await resolveLessonAccess(user, lesson.id);
  if (!lessonAccess.allowed && !isManager) {
    // Locked: prerequisite, draft or premium content — honest panel.
    return (
      <LockedPanel
        courseSlug={courseSlug}
        courseTitle={course.title}
        reason={lessonAccess.reason}
        enrolled={enrolled}
        premium={course.access === "PREMIUM"}
        lessonTitle={lesson.title}
      />
    );
  }

  // Quiz status for the sidebar (server-side, scoped to this student only).
  const quizRows = await db.quiz.findMany({
    where: { published: true, lessonId: { in: sequence.map((l) => l.id) } },
    select: { id: true, lessonId: true },
  });
  const quizAttemptRows = enrolled && quizRows.length > 0
    ? await db.quizAttempt.findMany({
        where: {
          userId: user.id,
          quizId: { in: quizRows.map((q) => q.id) },
          status: { in: ["SUBMITTED", "GRADED"] },
        },
        orderBy: { startedAt: "desc" },
        select: { quizId: true, passed: true },
      })
    : [];
  const quizStateByLesson = new Map<string, "passed" | "review" | "pending">();
  for (const quiz of quizRows) {
    if (!quiz.lessonId) continue;
    const attempts = quizAttemptRows.filter((a) => a.quizId === quiz.id);
    if (attempts.some((a) => a.passed === true)) quizStateByLesson.set(quiz.lessonId, "passed");
    else if (attempts.some((a) => a.passed === null)) quizStateByLesson.set(quiz.lessonId, "review");
    else quizStateByLesson.set(quiz.lessonId, "pending");
  }

  // Record the lesson start (idempotent).
  if (enrolled && lesson.status === "PUBLISHED") {
    await startLesson(user.id, lesson.id);
  }

  const prev = sequence[lessonIndex - 1];
  const next = sequence[lessonIndex + 1];
  const modules = await db.courseModule.findMany({
    where: { courseId: course.id, status: "PUBLISHED" },
    orderBy: { order: "asc" },
    select: { id: true, title: true },
  });
  const moduleById = new Map(modules.map((m) => [m.id, m]));

  return (
    <div className="mx-auto w-full max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={`/academy/${course.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {course.title}
          </Link>
          <h1 className="mt-1 text-lg font-semibold text-foreground sm:text-xl">{lesson.title}</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            <a href={`/community/new?lessonId=${lesson.id}`} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
              Discuss this lesson
            </a>
            <a href={`/dashboard/tutor/courses/${course.id}?lesson=${lesson.id}`} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
              Ask the AI tutor about this lesson
            </a>{" "}— access-checked, course-aware, never a trade recommendation.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {enrolled ? (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Course progress</p>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1.5 w-28 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${enrollment?.progress ?? 0}%` }} />
                </div>
                <span className="text-xs font-medium tabular-nums text-foreground">{enrollment?.progress ?? 0}%</span>
              </div>
            </div>
          ) : null}
          {enrolled ? (
            <CompleteLessonButton lessonId={lesson.id} completed={completedSet.has(lesson.id)} />
          ) : null}
        </div>
      </div>

      {course.isSample ? (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
          <FlaskConical className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>
            Development seed curriculum — the text is real education, the platform is running on
            demo content. Education only; trading involves a high risk of loss.
          </span>
        </p>
      ) : null}

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_18rem]">
        {/* Main content */}
        <div className="min-w-0 space-y-6">
          <LessonMedia
            type={lesson.type}
            videoUrl={lesson.videoUrl}
            audioUrl={lesson.audioUrl}
            embedUrl={lesson.embedUrl}
            sourceUrl={lesson.sourceUrl}
            title={lesson.title}
            lessonId={lesson.id}
            initialSeconds={currentProgress?.playbackSeconds ?? 0}
            resumeEnabled={enrolled}
          />

          {lesson.contentHtml ? (
            <article
              className="lesson-content max-w-3xl space-y-4 text-[15px] leading-relaxed text-foreground [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-border [&_pre]:bg-secondary/60 [&_pre]:p-3 [&_pre]:text-xs [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_code]:font-mono [&_em]:text-muted-foreground [&_strong]:font-semibold"
              dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(lesson.contentHtml) }}
            />
          ) : null}

          {lesson.quiz?.published ? (
            <QuizPlayer
              quizId={lesson.quiz.id}
              quizTitle={lesson.quiz.title}
              instructions={lesson.quiz.instructions}
              attemptLimit={lesson.quiz.attemptLimit}
              passingScore={lesson.quiz.passingScore}
            />
          ) : null}

          {lesson.attachments.length > 0 ? (
            <section aria-label="Lesson resources" className="space-y-2">
              <h2 className="text-sm font-semibold text-foreground">Downloads</h2>
              <ul className="space-y-2">
                {lesson.attachments.map((attachment) => (
                  <li key={attachment.id}>
                    <a
                      href={`/api/lessons/${lesson.id}/attachments/${attachment.id}`}
                      className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm text-primary outline-none hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <LessonTypeIcon type="PDF" />
                      {attachment.title}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <nav className="flex items-center justify-between gap-3 border-t border-border pt-4" aria-label="Lesson navigation">
            {prev ? (
              <Link
                href={`/learn/${course.slug}/${prev.slug}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                <span className="max-w-52 truncate">{prev.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link
                href={`/learn/${course.slug}/${next.slug}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="max-w-52 truncate">{next.title}</span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        </div>

        {/* Sidebar curriculum */}
        <aside className="lg:sticky lg:top-20 lg:h-fit" aria-label="Course curriculum">
          <Card>
            <CardContent className="p-0">
              <div className="border-b border-border px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Curriculum</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {sequence.filter((l) => completedSet.has(l.id)).length}/{sequence.length} lessons complete
                </p>
              </div>
              <ol className="max-h-[32rem] overflow-y-auto p-2">
                {sequence.map((item) => {
                  const locked = lockMap.get(item.id) ?? false;
                  const done = completedSet.has(item.id);
                  const current = item.id === lesson.id;
                  return (
                    <li key={item.id}>
                      <Link
                        href={`/learn/${course.slug}/${item.slug}`}
                        aria-current={current ? "true" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none",
                          current ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted focus-visible:bg-muted",
                        )}
                      >
                        {locked ? (
                          <Lock className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
                        ) : done ? (
                          <CircleCheck className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                        ) : (
                          <Circle className="size-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{item.title}</span>
                        {item.isPreview && !enrolled ? (
                          <Badge variant="secondary" className="shrink-0 text-[10px]">preview</Badge>
                        ) : null}
                        {enrolled && quizStateByLesson.get(item.id) === "passed" ? (
                          <Badge variant="secondary" className="shrink-0 bg-success/15 text-[10px] text-success">quiz passed</Badge>
                        ) : null}
                        {enrolled && quizStateByLesson.get(item.id) === "review" ? (
                          <Badge variant="secondary" className="shrink-0 text-[10px]">in review</Badge>
                        ) : null}
                        {locked ? <Badge variant="secondary" className="shrink-0 text-[10px]">locked</Badge> : null}
                      </Link>
                      <p className="sr-only">{moduleById.get(item.moduleId)?.title}</p>
                    </li>
                  );
                })}
              </ol>
              {enrolled ? (
                <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
                  A certificate requires every required lesson plus a passing score on each required-lesson assessment.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function LockedPanel({
  courseSlug,
  courseTitle,
  reason,
  enrolled,
  premium,
  lessonTitle,
}: {
  courseSlug: string;
  courseTitle: string;
  reason: string;
  enrolled: boolean;
  premium: boolean;
  lessonTitle: string;
}) {
  const messages: Record<string, { title: string; body: string }> = {
    PAYMENT_REQUIRED: {
      title: "This lesson is part of a Pro course",
      body: "An active Pro membership unlocks every lesson in this course. Free preview lessons are marked in the curriculum and stay open without a subscription — nothing is simulated.",
    },
    NOT_ENROLLED: {
      title: "Enroll to continue",
      body: "You are browsing without an active enrollment. Enroll to unlock the full curriculum and progress tracking.",
    },
    NOT_PUBLISHED: {
      title: "This lesson is not published yet",
      body: "The author is still working on it. Published lessons appear in the curriculum automatically.",
    },
    CONFLICT: {
      title: "Prerequisites not met",
      body: "Complete the earlier lessons marked as prerequisites to unlock this one.",
    },
  };
  const view = messages[reason] ?? {
    title: "Lesson locked",
    body: "This lesson is not available for your account right now.",
  };

  return (
    <div className="mx-auto max-w-2xl py-10">
      <Card>
        <CardContent className="space-y-4 p-6 text-center">
          <Lock className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-foreground">{view.title}</h1>
          <p className="text-sm text-muted-foreground">{view.body}</p>
          <p className="text-xs text-muted-foreground">
            Lesson: {lessonTitle} · Course: {courseTitle}
          </p>
          {reason === "PAYMENT_REQUIRED" ? (
            <div className="flex justify-center">
              <Button asChild>
                <Link href="/pricing">See Pro pricing</Link>
              </Button>
            </div>
          ) : !enrolled && !premium ? (
            <div className="flex justify-center">
              <EnrollButton slug={courseSlug} premium={false} />
            </div>
          ) : null}
          <Link href={`/academy/${courseSlug}`} className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
            Back to the course page
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
