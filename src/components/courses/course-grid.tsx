import Link from "next/link";
import { Clock, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CourseCover } from "@/components/marketing/course-cover";
import type { CourseCardData } from "@/modules/courses/queries";

/**
 * DB-backed course card for the course engine. Difficulty labels are
 * lower-cased for a calmer look; sample courses carry a visible marker.
 */
export function CourseCardDB({ course }: { course: CourseCardData }) {
  const published = course.status === "PUBLISHED";
  return (
    <Card className="group flex h-full flex-col overflow-hidden bg-card transition-colors hover:border-primary/40">
      <Link
        href={`/academy/${course.slug}`}
        className="block focus-visible:outline-2"
        aria-label={`${course.title} course page`}
      >
        <CourseCover slug={course.slug} title={course.title} className="rounded-b-none border-b" />
      </Link>
      <CardContent className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{course.difficulty.toLowerCase()}</Badge>
          <Badge variant="outline">{course.categoryName}</Badge>
          {course.access === "FREE" ? (
            <Badge variant="secondary" className="bg-success/15 text-success ring-1 ring-success/30">
              Free
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">Premium</Badge>
          )}
          {course.isSample ? (
            <Badge variant="outline" className="text-[10px] text-warning">demo content</Badge>
          ) : null}
        </div>
        <h3 className="text-base font-semibold text-foreground">
          <Link href={`/academy/${course.slug}`} className="outline-none focus-visible:underline">
            {course.title}
          </Link>
        </h3>
        <p className="line-clamp-3 flex-1 text-sm text-muted-foreground">{course.shortDescription}</p>
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ListChecks className="size-3.5" aria-hidden="true" />
            {published ? `${course.lessonCount} lessons` : "curriculum in development"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden="true" />
            ~{course.estimatedDurationHours} h
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/** Server-rendered grid — filters live in the URL params of the catalog page. */
export function CourseGrid({ courses }: { courses: readonly CourseCardData[] }) {
  if (courses.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        No courses match these filters yet.
      </p>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {courses.map((course) => (
        <CourseCardDB key={course.id} course={course} />
      ))}
    </div>
  );
}
