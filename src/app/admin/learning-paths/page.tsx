import { Route } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { LEARNING_PATHS } from "@/config/academy-data";

export default function AdminLearningPathsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Paths"
        description="The committed curricula. Editing tools arrive with the course engine."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning Paths" }]}
      />
      <div className="space-y-3">
        {LEARNING_PATHS.map((path) => (
          <div key={path.slug} className="rounded-xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">{path.title}</h2>
              <div className="flex gap-2">
                <Badge variant="secondary">{path.difficulty}</Badge>
                <Badge variant="outline">
                  {path.courseCount} {path.courseCount === 1 ? "course" : "courses"}
                </Badge>
              </div>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{path.description}</p>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">slug: {path.slug}</p>
          </div>
        ))}
      </div>
      <EmptyState
        icon={Route}
        title="Path management is not implemented yet"
        description="These paths are defined as code configuration for Phase 01A. A CRUD interface for paths arrives with the course engine."
        note="Phase 02 of the roadmap."
      />
    </div>
  );
}
