import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { SpaceFollowButton } from "@/components/community/space-follow-button";
import { ThreadCard } from "@/components/community/thread-card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canViewSpace } from "@/modules/community/access";
import { listThreads } from "@/modules/community/threads";
import { db } from "@/lib/db";
import type { DiscussionType } from "@prisma/client";

interface SpacePageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}

const TYPES: (DiscussionType | "ALL")[] = ["ALL", "GENERAL", "QUESTION", "EDUCATIONAL_ANALYSIS", "STRATEGY_DISCUSSION"];

/** Single space: discussion list with filters + follow + new-discussion CTA. */
export default async function CommunitySpacePage({ params, searchParams }: SpacePageProps) {
  const user = await requireAuthenticatedUser("/community/spaces");
  const { slug } = await params;
  const query = await searchParams;

  const space = await db.communitySpace.findUnique({ where: { slug } });
  // A guessed slug 404s; course spaces re-verify enrollment per visit.
  if (!space || space.status !== "ACTIVE") notFound();
  const view = await canViewSpace(user, space);
  if (!view.allowed) notFound();

  const type = query.type && query.type !== "ALL" && TYPES.includes(query.type as DiscussionType)
    ? (query.type as DiscussionType)
    : undefined;
  const page = Number(query.page ?? "1") || 1;
  const sort = query.sort === "popular" ? "popular" : query.sort === "top" ? "top" : "latest";
  const threads = await listThreads(user, space.id, {
    ...(type ? { type } : {}),
    ...(query.tag ? { tag: query.tag } : {}),
    ...(query.unanswered === "1" ? { unanswered: true } : {}),
    sort,
    page,
  });
  const follow = await db.spaceFollow.findUnique({
    where: { userId_spaceId: { userId: user.id, spaceId: space.id } },
    select: { id: true },
  });

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
      <PageHeader
        title={space.name}
        description={space.description}
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Spaces", href: "/community/spaces" }, { label: space.name }]}
      />
      <CommunityNav active="/community/spaces" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SpaceFollowButton spaceId={space.id} following={follow !== null} />
        {space.posting === "STAFF_ONLY" ? (
          <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Lock className="size-4" aria-hidden /> Staff-posted space — everyone can read.
          </p>
        ) : (
          <Button asChild size="sm">
            <Link href={`/community/new?spaceId=${space.id}`}>
              <MessageSquarePlus className="size-4" aria-hidden /> New discussion
            </Link>
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {TYPES.map((item) => (
          <Link
            key={item}
            href={`/community/spaces/${slug}${item === "ALL" ? "" : `?type=${item}`}`}
            className={`rounded-full border px-3 py-1.5 transition-colors ${
              (query.type ?? "ALL") === item ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"
            }`}
          >
            {item === "ALL" ? "All types" : item.replaceAll("_", " ").toLowerCase()}
          </Link>
        ))}
        <Link
          href={`/community/spaces/${slug}?unanswered=1`}
          className={`rounded-full border px-3 py-1.5 ${query.unanswered === "1" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}
        >
          Unanswered
        </Link>
      </div>

      {threads.total === 0 ? (
        <EmptyState
          title="No discussions in this space yet"
          description="Start the first discussion — a question about the topic, a process insight, or a lesson you are working through."
          note="Education only: no signals, no profit claims."
        />
      ) : (
        <div className="space-y-3">
          {threads.items.map((thread) => (
            <ThreadCard key={thread.id} thread={thread} />
          ))}
        </div>
      )}

      {threads.pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-2 text-sm">
          {threads.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/community/spaces/${slug}?${new URLSearchParams({ ...(type ? { type } : {}), page: String(threads.page - 1) }).toString()}`}>Previous</Link>
            </Button>
          ) : null}
          <span className="text-muted-foreground">Page {threads.page} of {threads.pageCount}</span>
          {threads.page < threads.pageCount ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/community/spaces/${slug}?${new URLSearchParams({ ...(type ? { type } : {}), page: String(threads.page + 1) }).toString()}`}>Next</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
