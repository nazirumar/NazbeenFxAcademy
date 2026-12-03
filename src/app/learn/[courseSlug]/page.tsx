import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { resolveCourseAccess } from "@/modules/courses/access";

/**
 * /learn/[courseSlug] — entry point: enrolled students resume their most
 * recent lesson; everyone else lands on the course page (which carries the
 * honest enrollment CTA).
 */
export default async function LearnEntryPage(props: PageProps<"/learn/[courseSlug]">) {
  const { courseSlug } = await props.params;
  const user = await requireAuthenticatedUser(`/learn/${courseSlug}`);

  const course = await db.course.findUnique({
    where: { slug: courseSlug },
    select: { id: true, status: true, access: true },
  });
  if (!course) notFound();

  const access = await resolveCourseAccess(user, course.id, { requireEnrollment: true });
  if (!access.allowed || !access.enrollmentId) {
    redirect(`/academy/${courseSlug}`);
  }

  const sequence = await db.lesson.findMany({
    where: { courseId: course.id, status: "PUBLISHED" },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: { id: true, slug: true },
  });

  const enrollment = await db.courseEnrollment.findUnique({
    where: { userId_courseId: { userId: user.id, courseId: course.id } },
    select: { lastLessonId: true },
  });

  const resumeLesson =
    sequence.find((l) => l.id === enrollment?.lastLessonId) ?? sequence[0];
  if (!resumeLesson) {
    // No published lessons yet — back to the course page.
    redirect(`/academy/${courseSlug}`);
  }
  redirect(`/learn/${courseSlug}/${resumeLesson.slug}`);
}
