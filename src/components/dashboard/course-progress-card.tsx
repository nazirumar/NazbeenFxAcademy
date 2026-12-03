import Link from "next/link";
import { BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CourseEnrollmentDTO } from "@/modules/dashboard/dto";

/**
 * Course enrollment card. Enrollment creation ships with the course engine —
 * the card renders whatever real enrollment records exist (empty for now).
 */
export function CourseProgressCard({ enrollment }: { enrollment: CourseEnrollmentDTO }) {
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <BookOpen className="size-3.5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium text-foreground">{enrollment.course.title}</p>
              <p className="text-xs text-muted-foreground">
                Enrolled{" "}
                {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(enrollment.enrolledAt)}
              </p>
            </div>
          </div>
          <Badge variant="secondary">{enrollment.status}</Badge>
        </div>
        <div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.max(0, Math.min(100, enrollment.progress))}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{enrollment.progress}% complete</p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/learn/${enrollment.course.slug}`}>Continue learning</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
