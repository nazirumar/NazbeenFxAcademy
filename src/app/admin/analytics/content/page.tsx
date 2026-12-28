import { PageHeader } from "@/components/shared/page-header";
import { AnalyticsNav } from "@/components/admin/analytics-nav";
import { requireMinimumRole } from "@/lib/authorization";
import { parseAnalyticsRange } from "@/modules/admin/analytics/filters";
import { getContentAnalytics } from "@/modules/admin/analytics/content";

interface PageProps { searchParams: Promise<Record<string, string | undefined>> }
export const metadata = { title: "Content performance - Admin" };

export default async function AdminContentAnalyticsPage({ searchParams }: PageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/analytics/content");
  const sp = await searchParams;
  const { range, normalized, invalidCustomRange } = parseAnalyticsRange({ range: sp.range, from: sp.from, to: sp.to });
  const result = await getContentAnalytics(admin, range);
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const d = result.data;

  return (
    <div className="space-y-6">
      <PageHeader title="Content performance" description="Honest status of content usage metrics and real content inventory." crumbs={[{ label: "Admin", href: "/admin" }, { label: "Analytics", href: "/admin/analytics" }, { label: "Content performance" }]} />
      <AnalyticsNav current="content" normalized={normalized} invalidCustomRange={invalidCustomRange} />

      <section aria-label="Usage metrics status" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Usage metrics — not tracked</h2>
        <p className="mt-1 text-xs text-muted-foreground">{d.note}</p>
        <ul className="mt-3 space-y-2 text-sm">
          {d.trackedMetrics.map((metric) => (
            <li key={metric.label} className="rounded-lg border border-border/70 p-3">
              <div className="flex items-center gap-2"><span className="font-medium">{metric.label}</span><span className="rounded bg-muted px-1.5 py-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">{metric.status}</span></div>
              <p className="mt-1 text-xs text-muted-foreground">{metric.reason}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Content inventory" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Content inventory (counts, not performance)</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div><p className="text-2xl font-semibold tabular-nums">{d.inventory.publishedCmsPages}</p><p className="text-xs text-muted-foreground">Published CMS pages</p></div>
          <div><p className="text-2xl font-semibold tabular-nums">{d.inventory.totalCmsPages}</p><p className="text-xs text-muted-foreground">All CMS pages</p></div>
          <div><p className="text-2xl font-semibold tabular-nums">{d.inventory.publishedLessons}</p><p className="text-xs text-muted-foreground">Published lessons</p></div>
          <div><p className="text-2xl font-semibold tabular-nums">{d.inventory.mediaAssets}</p><p className="text-xs text-muted-foreground">Media assets</p></div>
          <div><p className="text-2xl font-semibold tabular-nums">{d.inventory.lessonAttachments}</p><p className="text-xs text-muted-foreground">Lesson attachments</p></div>
        </div>
      </section>
    </div>
  );
}
