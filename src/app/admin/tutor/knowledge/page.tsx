import { PageHeader } from "@/components/shared/page-header";
import { AddSourceForms, NewSourceHint, SourceRow, type SourceRowView } from "@/components/tutor/admin-knowledge";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";

/**
 * Admin knowledge workspace — sources, approval workflow, processing status,
 * errors. Admins and instructors only (instructors cannot approve; approval
 * is admin-only by design).
 */
export default async function AdminKnowledgePage() {
  const user = await requireAuthenticatedUser("/admin/tutor/knowledge");
  void user;
  const sources = await db.knowledgeSource.findMany({
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { course: { select: { title: true } } },
  });
  const publishedCourses = await db.course.findMany({ where: { status: "PUBLISHED" }, select: { id: true, title: true }, orderBy: { title: "asc" } });
  const jobs = await db.knowledgeProcessingJob.findMany({ orderBy: { startedAt: "desc" }, take: 15, include: { source: { select: { title: true } } } });

  const views: SourceRowView[] = sources.map((source) => ({
    id: source.id,
    title: source.title,
    sourceType: source.sourceType,
    accessLevel: source.accessLevel,
    status: source.status,
    approval: source.approval,
    chunkCount: source.chunkCount,
    contentVersion: source.contentVersion,
    error: source.error,
    createdAt: source.createdAt.toISOString().slice(0, 10),
    courseTitle: source.course?.title ?? null,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge base management"
        description="The tutor's shared educational index. Sources enter the index only through the documented pipeline: register → approve → process (extract → chunk → index) → READY."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "AI Tutor", href: "/admin/tutor" }, { label: "Knowledge" }]}
      />

      <AddSourceForms courses={publishedCourses} />

      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Sources ({views.length})</h2>
        {views.length === 0 ? (
          <NewSourceHint />
        ) : (
          <ul className="space-y-3">
            {views.map((source) => <SourceRow key={source.id} source={source} />)}
          </ul>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Processing jobs (latest 15)</h2>
        {jobs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No processing jobs yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {jobs.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-1.5 text-xs last:border-b-0">
                <span className="min-w-0 truncate text-foreground">{job.source.title}</span>
                <span className="text-muted-foreground">
                  {job.status.toLowerCase()}
                  {job.detail ? ` · ${job.detail}` : ""}
                  {job.error ? ` · ${job.error}` : ""} · {job.startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
