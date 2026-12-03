import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { TutorGate } from "@/components/tutor/tutor-gate";
import { CourseTutorPanel, type CourseLessonOption } from "@/components/tutor/course-tutor";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { userCanAccessCourse } from "@/modules/tutor/knowledge";
import { getProviderStatus } from "@/lib/ai/provider";
import { db } from "@/lib/db";

/**
 * Course-aware tutor — verifies course access BEFORE listing lessons; the
 * lesson picker contains only published lessons of this published course.
 */
export default async function TutorCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/tutor/courses");
  if (!(await canAccessAiJournal(user))) {
    return <TutorGate crumb="Course tutor" />;
  }
  const { courseId } = await params;
  const query = await searchParams;
  const provider = getProviderStatus();

  const course = await db.course.findFirst({
    where: { id: courseId, status: "PUBLISHED" },
    select: { id: true, title: true },
  });
  // A guessed course id gets a 404 — and access is verified explicitly.
  if (!course || !(await userCanAccessCourse(user, courseId))) notFound();

  const lessons = await db.lesson.findMany({
    where: { courseId, status: "PUBLISHED", module: { status: "PUBLISHED" } },
    orderBy: { order: "asc" },
    select: { id: true, title: true, slug: true, module: { select: { title: true, order: true } } },
    take: 200,
  });
  const lessonOptions: CourseLessonOption[] = lessons.map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    moduleTitle: lesson.module.title,
    slug: lesson.slug,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Course tutor"
        description={`Ask about lessons and generate AI summaries for "${course.title}". Lesson access is enforced on every request.`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Course tutor" }]}
      />
      <TutorNav />
      {lessonOptions.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">This course has no published lessons yet — the tutor has nothing course-specific to discuss.</p>
      ) : (
        <CourseTutorPanel
          courseId={courseId}
          courseTitle={course.title}
          lessons={lessonOptions}
          providerConfigured={provider.configured}
          preselectedLessonId={query.lesson}
        />
      )}
    </div>
  );
}
