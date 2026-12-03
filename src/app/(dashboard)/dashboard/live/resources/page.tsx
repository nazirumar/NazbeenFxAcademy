import Link from "next/link";
import { Download, FolderOpen } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { canAccessSessionContent, canViewSession, type AccessSession } from "@/modules/live/access";

/**
 * Resource library across sessions the member can access. Visibility and
 * participation are resolved server-side per session before a row renders.
 */
export default async function ResourcesPage() {
  const user = await requireAuthenticatedUser("/dashboard/live/resources");
  const resources = await db.liveSessionResource.findMany({
    where: { OR: [{ visibleFrom: null }, { visibleFrom: { lte: new Date() } }] },
    include: { session: { select: { id: true, slug: true, title: true, startsAt: true, status: true, visibility: true, courseId: true, createdById: true, endsAt: true, joinWindowMinutes: true } } },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  const visible: { id: string; title: string; kind: string; sessionSlug: string; sessionTitle: string; startsAt: Date; externalUrl: string | null }[] = [];
  const seen = new Set<string>();
  for (const resource of resources) {
    if (seen.has(resource.session.id)) continue;
    const view = await canViewSession(user, resource.session as AccessSession);
    if (!view.allowed) continue;
    const content = await canAccessSessionContent(user, resource.session as AccessSession);
    if (!content.allowed) continue;
    seen.add(resource.session.id);
    for (const item of resources.filter((row) => row.session.id === resource.session.id)) {
      visible.push({
        id: item.id,
        title: item.title,
        kind: item.kind,
        sessionSlug: item.session.slug,
        sessionTitle: item.session.title,
        startsAt: item.session.startsAt,
        externalUrl: item.externalUrl,
      });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Session resources"
        description="Notes, slides, worksheets and approved links from sessions you participate in."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "Resources" }]}
      />
      {visible.length === 0 ? (
        <EmptyState icon={FolderOpen} title="No resources yet" description="Instructors publish materials before and after sessions — they appear here for registered participants." />
      ) : (
        <ul className="space-y-2">
          {visible.map((resource) => (
            <li key={resource.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{resource.title}</span>
                <span className="ml-2 text-xs text-muted-foreground">
                  <Link href={`/dashboard/live/${resource.sessionSlug}`} className="hover:underline">{resource.sessionTitle}</Link> · {resource.kind.replaceAll("_", " ").toLowerCase()}
                </span>
              </div>
              <a href={`/api/live/resources/${resource.id}/download`} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                <Download className="size-4" aria-hidden /> {resource.externalUrl ? "Open" : "Download"}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
