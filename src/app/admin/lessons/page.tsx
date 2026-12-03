import { FileText } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";

export default function AdminLessonsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Lessons"
        description="Lesson editor, video hosting and quizzes arrive with the course engine."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Lessons" }]}
      />
      <EmptyState
        icon={FileText}
        title="No lessons exist yet"
        description="Lessons depend on the storage service for media and the course engine for structure. Both are provisioned in the codebase but not yet configured — see docs/roadmap.md."
        note="Phase 02–03 of the roadmap."
      />
    </div>
  );
}
