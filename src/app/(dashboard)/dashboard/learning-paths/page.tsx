import Link from "next/link";
import { Lock, CircleCheck, Circle } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getLearningPaths, getUserEnrollments } from "@/modules/courses/queries";

export const metadata = { title: "Learning Paths — Nazbeen Academy" };

/**
 * Learning paths from the database: ordered, real courses. Progress is
 * computed from the student's own enrollments; planned courses inside a path
 * are shown honestly as "in development" (and are not clickable).
 */
export default async function LearningPathsPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning-paths");
  const [paths, enrollments] = await Promise.all([
    getLearningPaths(),
    getUserEnrollments(user.id),
  ]);
  const enrolledByCourse = new Map(enrollments.map((e) => [e.courseId, e]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Paths"
        description="Committed curricula in planned order. Path progress counts your enrolled courses; unpublished courses are shown as in development."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Learning Paths" }]}
      />

      <div className="grid gap-4 md:grid-cols-2">
        {paths.map((path, index) => {
          const requiredCourses = path.courses.filter((c) => c.isRequired);
          const completed = requiredCourses.filter(
            (c) => enrolledByCourse.get(c.course.id)?.status === "COMPLETED",
          ).length;
          const totalRequired = requiredCourses.length;
          const progressPct = totalRequired > 0 ? Math.round((completed / totalRequired) * 100) : 0;

          return (
            <Card key={path.slug}>
              <CardContent className="flex h-full flex-col gap-3 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {totalRequired > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {completed}/{totalRequired} required courses complete
                    </span>
                  ) : null}
                </div>
                <h2 className="text-sm font-semibold text-foreground">{path.title}</h2>
                <p className="text-xs text-muted-foreground">{path.description}</p>
                {totalRequired > 0 ? (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${progressPct}%` }} />
                  </div>
                ) : null}
                <ol className="mt-1 flex-1 space-y-2">
                  {path.courses.map((entry) => {
                    const enrollment = enrolledByCourse.get(entry.course.id);
                    const published = entry.course.status === "PUBLISHED";
                    return (
                      <li key={entry.course.id}>
                        {published ? (
                          <Link
                            href={`/academy/${entry.course.slug}`}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 outline-none hover:border-primary/50 focus-visible:border-primary"
                          >
                            <PathEntryTitle title={entry.course.title} description={entry.course.shortDescription} />
                            <PathEntryState enrollment={enrollment?.status ?? null} published={published} />
                          </Link>
                        ) : (
                          <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 opacity-70">
                            <PathEntryTitle title={entry.course.title} description={entry.course.shortDescription} />
                            <PathEntryState enrollment={null} published={published} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function PathEntryTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{description}</p>
    </div>
  );
}

function PathEntryState({
  enrollment,
  published,
}: {
  enrollment: "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED" | null;
  published: boolean;
}) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {published ? null : <Badge variant="secondary" className="text-[10px]">in development</Badge>}
      {enrollment === "COMPLETED" ? (
        <CircleCheck className="size-4 text-success" aria-hidden="true" />
      ) : enrollment ? (
        <Circle className="size-4 text-primary" aria-hidden="true" />
      ) : (
        <Lock className="size-3.5 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}
