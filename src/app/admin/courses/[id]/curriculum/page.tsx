import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { CurriculumBuilder } from "@/components/courses/curriculum-builder";
import { requirePermission } from "@/lib/authorization";
import { getCurriculumForAuthoring } from "@/modules/courses/queries";

export const metadata = { title: "Curriculum builder — Nazbeen Academy Admin" };

export default async function AdminCurriculumPage(props: PageProps<"/admin/courses/[id]/curriculum">) {
  await requirePermission("courses:manage", "/admin/courses");
  const { id } = await props.params;

  const course = await getCurriculumForAuthoring(id);
  if (!course) notFound();

  const allLessons = course.modules.flatMap((m) =>
    m.lessons.map((l) => ({ id: l.id, title: `${m.title} › ${l.title}` })),
  );

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={`Curriculum: ${course.title}`}
        description="Modules and lessons with accessible reordering, publication flags, prerequisites and per-lesson assessments. Publishing validation happens on the course page."
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Courses", href: "/admin/courses" },
          { label: "Curriculum" },
        ]}
      />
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
    </div>
  );
}
