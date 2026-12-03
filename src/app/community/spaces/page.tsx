import Link from "next/link";
import { Lock, MessagesSquare, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { SpaceFollowButton } from "@/components/community/space-follow-button";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listActiveSpaces } from "@/modules/community/spaces";
import { db } from "@/lib/db";

interface SpacesPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Community spaces (Phase 10) — real counts only. */
export default async function CommunitySpacesPage({ searchParams }: SpacesPageProps) {
  const user = await requireAuthenticatedUser("/community/spaces");
  const query = await searchParams;
  const spaces = await listActiveSpaces();
  const followRows = await db.spaceFollow.findMany({ where: { userId: user.id }, select: { spaceId: true } });
  const followedIds = new Set(followRows.map((row) => row.spaceId));
  const threadCounts = await db.discussionThread.groupBy({
    by: ["spaceId"],
    where: { status: "VISIBLE" },
    _count: { id: true },
  });
  const countBySpace = new Map(threadCounts.map((row) => [row.spaceId, row._count.id]));
  const courseSpaces = query.view === "courses";
  const visible = spaces.filter((space) => (courseSpaces ? space.kind === "COURSE" : true));

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
      <PageHeader
        title="Spaces"
        description="Topic-based boards moderated against signal-sharing and profit-bragging. Course spaces are only visible to enrolled students."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Spaces" }]}
      />
      <CommunityNav active="/community/spaces" />

      <div className="flex gap-2 text-sm">
        <Link
          href="/community/spaces"
          className={`rounded-full border px-3 py-1.5 ${!courseSpaces ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}
        >
          All spaces
        </Link>
        <Link
          href="/community/spaces?view=courses"
          className={`rounded-full border px-3 py-1.5 ${courseSpaces ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}
        >
          Course discussions
        </Link>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {visible.map((space) => (
          <li key={space.id} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">
                  <Link href={`/community/spaces/${space.slug}`} className="hover:text-primary hover:underline">
                    {space.name}
                  </Link>
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{space.description}</p>
              </div>
              <SpaceFollowButton spaceId={space.id} following={followedIds.has(space.id)} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MessagesSquare className="size-3.5" aria-hidden /> {countBySpace.get(space.id) ?? 0} discussion(s)
              </span>
              {space.posting === "STAFF_ONLY" ? <Badge variant="secondary">Staff-posted</Badge> : null}
              {space.kind === "COURSE" ? (
                <span className="inline-flex items-center gap-1">
                  <Lock className="size-3.5" aria-hidden /> Enrollment required
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3.5" aria-hidden /> Open to all students
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
