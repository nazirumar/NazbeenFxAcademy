import Link from "next/link";
import { ArrowRight, Clock, ListChecks, Lock } from "lucide-react";
import { AvailabilityBadge } from "@/components/shared/availability-badge";
import { CourseCover } from "@/components/marketing/course-cover";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { Course } from "@/config/academy-data";

/**
 * Course card for catalog grids. Shows planned-curriculum scope honestly:
 * "In development" badge, planned duration/lesson counts, free/premium tag.
 */
export function CourseCard({ course }: { course: Course }) {
  return (
    <Card className="group flex h-full flex-col overflow-hidden bg-card transition-colors hover:border-primary/40">
      <Link href={`/academy/${course.slug}`} className="block focus-visible:outline-2">
        <CourseCover slug={course.slug} title={course.title} className="rounded-b-none border-b" />
      </Link>
      <CardContent className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{course.difficulty}</Badge>
          <Badge variant="outline">{course.category}</Badge>
          {course.access === "free" ? (
            <Badge
              variant="secondary"
              className="bg-success/15 text-success ring-1 ring-success/30"
            >
              Free
            </Badge>
          ) : (
            <Badge variant="outline" className="gap-1 text-muted-foreground">
              <Lock className="size-3" aria-hidden="true" />
              Premium
            </Badge>
          )}
          <AvailabilityBadge status="in-development" className="ml-auto" />
        </div>

        <h3 className="text-base font-semibold text-foreground">
          <Link
            href={`/academy/${course.slug}`}
            className="transition-colors hover:text-primary focus-visible:outline-2"
          >
            {course.title}
          </Link>
        </h3>
        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
          {course.description}
        </p>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Clock className="size-3.5" aria-hidden="true" />
            {course.plannedDurationHours}h planned
          </span>
          <span className="flex items-center gap-1.5">
            <ListChecks className="size-3.5" aria-hidden="true" />
            {course.plannedLessonCount} lessons planned
          </span>
          <span className="flex items-center gap-1 font-medium text-primary">
            Details
            <ArrowRight
              className="size-3.5 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
