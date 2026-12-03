import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { DiscussionCreator, MaterialManager, ResourceDeleteButton } from "@/components/live/session-staff-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { canManageSession } from "@/modules/live/access";
import { resourceStorageConfigured } from "@/modules/live/materials";

/** Resources + replay + linked-discussion workspace for one session. */
export default async function SessionResourcesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAuthenticatedUser("/instructor/live");
  const { id } = await params;
  const session = await db.liveSession.findUnique({
    where: { id },
    select: { id: true, title: true, createdById: true, recording: { select: { title: true, status: true, accessLevel: true, description: true, url: true } }, communityThreadId: true },
  });
  if (!session) notFound();
  if (!(await canManageSession(user, session))) notFound();

  const [resources, spaces] = await Promise.all([
    db.liveSessionResource.findMany({ where: { sessionId: id }, orderBy: { createdAt: "asc" } }),
    db.communitySpace.findMany({ where: { status: "ACTIVE", posting: "OPEN" }, select: { id: true, name: true }, orderBy: { sortOrder: "asc" } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Resources — ${session.title}`}
        description="Files are validated (type, size, magic bytes), stored under random keys and served only through the access-checked route."
        crumbs={[{ label: "Instructor", href: "/instructor/live" }, { label: session.title, href: `/instructor/live/${id}` }, { label: "Resources" }]}
      />

      {resources.length > 0 ? (
        <ul className="space-y-2">
          {resources.map((resource) => (
            <li key={resource.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <span>
                <span className="font-medium">{resource.title}</span>
                <span className="ml-2 text-xs text-muted-foreground">{resource.kind.replaceAll("_", " ").toLowerCase()}{resource.sizeBytes ? ` · ${(resource.sizeBytes / 1024).toFixed(0)} KB` : ""}</span>
              </span>
              <ResourceDeleteButton resourceId={resource.id} sessionId={id} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No resources published for this session yet.</p>
      )}

      <MaterialManager sessionId={id} canUploadFiles={resourceStorageConfigured()} recording={session.recording} />

      <section aria-label="Discussion" className="rounded-xl border border-border bg-surface p-4">
        <h3 className="mb-2 text-sm font-semibold">Community discussion (Phase 10 integration)</h3>
        <DiscussionCreator sessionId={id} spaces={spaces} linkedThreadId={session.communityThreadId} />
      </section>
    </div>
  );
}
