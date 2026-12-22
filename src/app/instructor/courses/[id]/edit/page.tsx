import { forbidden, notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { StatusActions } from "@/components/courses/status-actions";
import { CurriculumBuilder } from "@/components/courses/curriculum-builder";
import { CourseForm } from "@/components/courses/course-form";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { hasMinimumRole } from "@/modules/auth/roles";
import { getCategories, getCurriculumForAuthoring, isInstructorOf, parseStringArray } from "@/modules/courses/queries";
import { getCoursePublishChecklist } from "@/modules/courses/service";

export const metadata = { title: "Manage course — Nazbeen Academy Instructor" };

/**
 * Instructor course management — details, curriculum and status in one page.
 * Instructors may only open courses they are assigned to (ownership is
 * re-verified server-side; admins see any course).
 */
export default async function InstructorEditCoursePage(
  props: PageProps<"/instructor/courses/[id]/edit">,
) {
  const user = await requireAuthenticatedUser("/instructor/courses");
  const { id } = await props.params;

  const isAdmin = hasMinimumRole(user, "ADMIN");
  if (!isAdmin) {
    const assigned = await isInstructorOf(user.id, id);
    if (!assigned) forbidden();
  }

  const [course, categories] = await Promise.all([
    getCurriculumForAuthoring(id),
    getCategories(),
  ]);
  if (!course) notFound();
  const checklistResult = await getCoursePublishChecklist(course.id);
  const checklist = checklistResult.ok ? checklistResult.data : [];

  const detail = await db.course.findUnique({
    where: { id },
    select: { title: true, shortDescription: true, fullDescription: true, categoryId: true, difficulty: true, access: true, estimatedDurationHours: true, thumbnailUrl: true, coverImageUrl: true, objectives: true, prerequisites: true, seoTitle: true, seoDescription: true, status: true },
  });
  if (!detail) notFound();

  const allLessons = course.modules.flatMap((m) =>
    m.lessons.map((l) => ({ id: l.id, title: `${m.title} › ${l.title}` })),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={course.title}
        description={`${detail.shortDescription}`}
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Courses", href: "/instructor/courses" }, { label: "Manage" }]}
      />

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Publication workflow</h2>
          <p className="mt-1 text-xs text-muted-foreground">Draft → In review → Published. Server-validated; publish snapshots the curriculum.</p>
          <div className="mt-3">
            <StatusActions courseId={course.id} status={detail.status} checklist={checklist} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Course details</h2>
          <CourseForm
            mode="edit"
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            values={{
              id: course.id,
              title: course.title,
              slug: course.slug,
              shortDescription: detail.shortDescription,
              fullDescription: detail.fullDescription,
              categoryId: detail.categoryId,
              difficulty: detail.difficulty,
              access: detail.access,
              estimatedDurationHours: detail.estimatedDurationHours,
              thumbnailUrl: detail.thumbnailUrl ?? "",
              coverImageUrl: detail.coverImageUrl ?? "",
              objectives: parseStringArray(detail.objectives).join("\n"),
              prerequisites: parseStringArray(detail.prerequisites).join("\n"),
              seoTitle: detail.seoTitle ?? "",
              seoDescription: detail.seoDescription ?? "",
            }}
          />
        </CardContent>
      </Card>

      <section aria-labelledby="builder-heading" className="space-y-4">
        <h2 id="builder-heading" className="text-sm font-semibold text-foreground">Curriculum builder</h2>
        <CurriculumBuilder
          courseId={course.id}
          courseSlug={course.slug}
          courseStatus={course.status}
          modules={course.modules.map((m) => ({
            id: m.id,
            title: m.title,
            description: m.description,
            order: m.order,
            status: m.status,
            lessons: m.lessons.map((l) => ({
              id: l.id,
              slug: l.slug,
              title: l.title,
              type: l.type,
              status: l.status,
              order: l.order,
              isRequired: l.isRequired,
              isPreview: l.isPreview,
              durationMinutes: l.durationMinutes,
              prerequisiteIds: l.prerequisites.map((p) => p.prerequisiteLessonId),
              contentHtml: l.contentHtml,
              videoUrl: l.videoUrl,
              audioUrl: l.audioUrl,
              embedUrl: l.embedUrl,
              sourceUrl: l.sourceUrl,
              attachments: l.attachments,
              quiz: l.quiz,
            })),
          }))}
          allLessonOptions={allLessons}
        />
      </section>
    </div>
  );
}
