import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, ListChecks, FlaskConical, CircleCheck, ChevronRight, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CourseCover } from "@/components/marketing/course-cover";
import { EnrollButton } from "@/components/courses/student-actions";
import { LessonTypeIcon } from "@/components/courses/lesson-media";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/authorization";
import { getPublishedCourseBySlug } from "@/modules/courses/queries";
import { COURSE_COVERS } from "@/config/visual-assets";

/**
 * Public course detail — DB-backed. Draft/IN_REVIEW courses 404 here (in-review
 * courses are shown as honest metadata on the catalog, never as public pages).
 */
export async function generateMetadata(props: PageProps<"/academy/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const course = await getPublishedCourseBySlug(slug);
  if (!course) return { title: "Course not found" };
  const image = COURSE_COVERS[course.slug];
  return {
    title: course.seoTitle ?? `${course.title} — Nazbeen Academy`,
    description: course.seoDescription ?? course.shortDescription,
    alternates: { canonical: `/academy/${course.slug}` },
    openGraph: image
      ? { images: [{ url: image, alt: `Abstract cover artwork for ${course.title}` }] }
      : undefined,
    twitter: image ? { card: "summary_large_image", images: [image] } : undefined,
  };
}

export default async function CourseDetailPage(props: PageProps<"/academy/[slug]">) {
  const { slug } = await props.params;
  const course = await getPublishedCourseBySlug(slug);
  if (!course) notFound();
  if (course.status !== "PUBLISHED") {
    // In-review course: honest metadata teaser — no curriculum, no
    // enrollment. Drafts and archived courses stay 404.
    if (course.status !== "IN_REVIEW") notFound();
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <Badge variant="secondary" className="text-[10px]">
            in review
          </Badge>
          <h1 className="mt-3 text-2xl font-semibold text-foreground">{course.title}</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">
            {course.shortDescription}
          </p>
          <p className="mx-auto mt-4 max-w-xl text-xs text-muted-foreground">
            This course is still in review — its curriculum is being prepared and is not published
            yet. There is nothing to enroll in yet, and no preview is simulated.
          </p>
          <Link
            href="/academy"
            className="mt-6 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Back to the catalog
          </Link>
        </div>
      </div>
    );
  }

  const viewer = await getCurrentUser();
  const [instructorRows, enrollment] = await Promise.all([
    db.courseInstructor.findMany({
      where: { courseId: course.id },
      select: { user: { select: { name: true, email: true } } },
    }),
    viewer
      ? db.courseEnrollment.findUnique({
          where: { userId_courseId: { userId: viewer.id, courseId: course.id } },
          select: { status: true },
        })
      : Promise.resolve(null),
  ]);
  const instructorNames = instructorRows.map((row) => row.user.name ?? row.user.email).filter(Boolean);
  const isEnrolled = Boolean(enrollment && (enrollment.status === "ACTIVE" || enrollment.status === "COMPLETED"));
  const lessons = course.modules.flatMap((m) => m.lessons);
  const totalMinutes = lessons.reduce((sum, l) => sum + l.durationMinutes, 0);
  const previewCount = lessons.filter((l) => l.isPreview).length;
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{course.difficulty.toLowerCase()}</Badge>
              <Badge variant="outline">{course.category.name}</Badge>
              <Badge
                variant="secondary"
                className={
                  course.access === "FREE"
                    ? "bg-success/15 text-success ring-1 ring-success/30"
                    : "text-muted-foreground"
                }
              >
                {course.access === "FREE" ? "Free" : "Premium — included with Pro"}
              </Badge>
              {course.isSample ? (
                <Badge variant="outline" className="text-warning">
                  demo content
                </Badge>
              ) : null}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {course.title}
            </h1>
            <p className="max-w-3xl text-sm text-muted-foreground">{course.shortDescription}</p>
            <CourseCover
              slug={course.slug}
              title={course.title}
              className="aspect-[2/1] rounded-xl border"
            />
          </div>

          {course.isSample ? (
            <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
              <FlaskConical className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
              <span>
                This is the development seed curriculum — real educational text running on demo
                content. Education only; trading involves a high risk of loss and nothing here is
                financial advice.
              </span>
            </p>
          ) : null}

          <section aria-labelledby="about-heading" className="space-y-3">
            <h2 id="about-heading" className="text-sm font-semibold text-foreground">
              About this course
            </h2>
            <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              {course.fullDescription.split("\n\n").map((paragraph, i) => (
                <p key={i}>{paragraph}</p>
              ))}
            </div>
          </section>

          {course.objectives.length > 0 ? (
            <section aria-labelledby="objectives-heading" className="space-y-3">
              <h2 id="objectives-heading" className="text-sm font-semibold text-foreground">
                What you will learn
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {course.objectives.map((objective) => (
                  <li
                    key={objective}
                    className="flex items-start gap-2 text-sm text-muted-foreground"
                  >
                    <CircleCheck
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    {objective}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="curriculum-heading" className="space-y-3">
            <h2 id="curriculum-heading" className="text-sm font-semibold text-foreground">
              Curriculum
            </h2>
            <p className="text-xs text-muted-foreground">
              {course.totalLessons} lessons
              {course.quizCount > 0 ? ` · ${course.quizCount} assessments` : ""} ·{" "}
              {totalMinutes > 0
                ? `${Math.round(totalMinutes / 60)} h ${totalMinutes % 60} min of material`
                : "self-paced"}
              {previewCount > 0 ? " · preview lessons can be opened without enrolling" : ""}
            </p>
            <div className="space-y-3">
              {course.modules.map((module, moduleIndex) => (
                <Card key={module.id}>
                  <CardContent className="p-0">
                    <div className="border-b border-border px-4 py-3">
                      <p className="text-sm font-medium text-foreground">
                        <span className="mr-2 font-mono text-xs text-primary">
                          {String(moduleIndex + 1).padStart(2, "0")}
                        </span>
                        {module.title}
                      </p>
                      {module.description ? (
                        <p className="mt-1 text-xs text-muted-foreground">{module.description}</p>
                      ) : null}
                    </div>
                    <ul>
                      {module.lessons.map((lesson) => (
                        <li
                          key={lesson.id}
                          className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-2.5 last:border-b-0"
                        >
                          <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                            <LessonTypeIcon type={lesson.type} className="size-3.5 shrink-0" />
                            {lesson.isPreview ? (
                              <Link
                                href={`/learn/${course.slug}/${lesson.slug}`}
                                className="truncate text-foreground underline-offset-4 hover:text-primary hover:underline"
                              >
                                {lesson.title}
                              </Link>
                            ) : (
                              <span className="truncate">{lesson.title}</span>
                            )}
                            <span className="shrink-0 text-xs">{lesson.durationMinutes} min</span>
                          </span>
                          <span className="shrink-0">
                            {lesson.isPreview ? (
                              <Badge variant="secondary" className="text-[10px]">
                                free preview
                              </Badge>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>

          {course.prerequisites.length > 0 ? (
            <section aria-labelledby="prerequisites-heading" className="space-y-3">
              <h2 id="prerequisites-heading" className="text-sm font-semibold text-foreground">
                Prerequisites
              </h2>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                {course.prerequisites.map((prerequisite) => (
                  <li key={prerequisite} className="flex items-start gap-2">
                    <ChevronRight
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    {prerequisite}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        {/* Enrollment sidebar */}
        <aside className="lg:sticky lg:top-20 lg:h-fit">
          <Card>
            <CardContent className="space-y-4 p-5">
              <CourseCover slug={course.slug} title={course.title} className="rounded-lg border" />
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Lessons</dt>
                  <dd className="inline-flex items-center gap-1 text-foreground">
                    <ListChecks className="size-3" aria-hidden="true" />
                    {course.totalLessons}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Assessments</dt>
                  <dd className="text-foreground">{course.quizCount}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Estimated effort</dt>
                  <dd className="inline-flex items-center gap-1 text-foreground">
                    <Clock className="size-3" aria-hidden="true" />~{course.estimatedDurationHours}{" "}
                    h
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Free previews</dt>
                  <dd className="text-foreground">
                    {previewCount} lesson{previewCount === 1 ? "" : "s"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Instructor</dt>
                  <dd className="inline-flex items-center gap-1 text-right text-muted-foreground">
                    <Users className="size-3 shrink-0" aria-hidden="true" />
                    {instructorNames.length > 0 ? instructorNames.join(", ") : "to be assigned"}
                  </dd>
                </div>
              </dl>
              <div className="border-t border-border pt-4">
                {isEnrolled ? (
                  <Button asChild className="w-full">
                    <Link href={`/learn/${course.slug}`}>Continue learning</Link>
                  </Button>
                ) : (
                  <EnrollButton slug={course.slug} premium={course.access === "PREMIUM"} />
                )}
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                Education only. Nothing on this page is financial advice; forex trading carries a
                high risk of loss. Course completion certificates confirm curriculum completion —
                never trading performance.
              </p>
              <p className="text-[11px] text-muted-foreground">
                Course updated {dateFormatter.format(course.updatedAt)}
              </p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
