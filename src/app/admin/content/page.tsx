import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { getCourseQuality } from "@/modules/admin/metrics";
import { listContentReviewQueue, listContentHistory } from "@/modules/admin/operations";
import { hasPermission } from "@/modules/auth/roles";

export const metadata = { title: "Content governance — Admin" };

export default async function AdminContentPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/content");
  const [queue, history] = await Promise.all([listContentReviewQueue(admin), listContentHistory(admin)]);
  const canReview = hasPermission(admin, "content:review");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Content governance"
        description="Lifecycle review over the existing course statuses (DRAFT → IN_REVIEW → PUBLISHED/ARCHIVED). Community content moderation lives in its own queue."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Content" }]}
        actions={
          <div className="flex gap-2 text-xs">
            <Link href="/admin/content/review" className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:text-primary hover:underline">Review queue →</Link>
            <Link href="/admin/courses/quality" className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:text-primary hover:underline">Course quality →</Link>
            <Link href="/admin/community" className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:text-primary hover:underline">Community moderation →</Link>
          </div>
        }
      />
      <section aria-label="Courses pending review" className="space-y-2">
        <h2 className="text-sm font-semibold">Courses in DRAFT / IN_REVIEW ({queue.ok ? queue.data.length : "—"})</h2>
        {queue.ok && queue.data.length > 0 ? (
          <ul className="space-y-2">
            {queue.data.slice(0, 10).map((row) => (
              <li key={row.courseId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <div>
                  <span className="font-medium">{row.courseTitle}</span>
                  <span className="text-xs text-muted-foreground"> · {row.status.toLowerCase().replaceAll("_", " ")} · {row.lessons} lesson(s){row.reviewerEmail ? ` · reviewer ${row.reviewerEmail}` : ""}</span>
                </div>
                {canReview ? <Link href={`/admin/content/review?course=${row.courseId}`} className="text-xs text-primary underline">Review →</Link> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No courses awaiting review.</p>
        )}
        {!canReview ? <p className="text-xs text-muted-foreground">content:review permission required to claim and decide reviews.</p> : null}
      </section>
      <section aria-label="Publication history" className="space-y-2">
        <h2 className="text-sm font-semibold">Publication & review history</h2>
        {history.ok && history.data.length > 0 ? (
          <ul className="space-y-1 text-sm">
            {history.data.slice(0, 12).map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-1.5 last:border-0">
                <span className="font-mono text-xs">{entry.action}{entry.reason ? ` · ${entry.reason.slice(0, 80)}` : ""}</span>
                <span className="text-xs text-muted-foreground">{entry.actorEmail ?? "system"} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No content governance events recorded yet.</p>
        )}
      </section>
    </div>
  );
}
