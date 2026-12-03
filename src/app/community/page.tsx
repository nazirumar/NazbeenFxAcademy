import Link from "next/link";
import { MessageSquarePlus, Rss } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { ThreadCard } from "@/components/community/thread-card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { communityFeed } from "@/modules/community/threads";
import { ensureCommunitySettings } from "@/modules/community/spaces";
import type { DiscussionType } from "@prisma/client";

const TYPES: (DiscussionType | "ALL")[] = ["ALL", "GENERAL", "QUESTION", "EDUCATIONAL_ANALYSIS", "STRATEGY_DISCUSSION"];

interface CommunityFeedPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Community feed (Phase 10) — recent discussions across readable spaces. */
export default async function CommunityFeedPage({ searchParams }: CommunityFeedPageProps) {
  const user = await requireAuthenticatedUser("/community");
  const query = await searchParams;
  const settings = await ensureCommunitySettings();

  const type = TYPES.includes((query.type ?? "ALL") as DiscussionType) && query.type !== "ALL"
    ? (query.type as DiscussionType)
    : undefined;
  const sort = query.sort === "popular" ? "popular" : "latest";
  const page = Number(query.page ?? "1") || 1;
  const feed = await communityFeed(user, {
    ...(type ? { type } : {}),
    ...(query.tag ? { tag: query.tag } : {}),
    ...(query.unanswered === "1" ? { unanswered: true } : {}),
    sort,
    page,
  });

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
      <PageHeader
        title="Community"
        description="Learn out loud with other students — questions, process reviews and course discussion. Education only: no signals, no profit claims, no price predictions."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community" }]}
      />
      <CommunityNav active="/community" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {TYPES.map((item) => (
            <Link
              key={item}
              href={`/community${item === "ALL" ? "" : `?type=${item}`}`}
              className={`rounded-full border px-3 py-1.5 transition-colors ${
                (query.type ?? "ALL") === item
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              {item === "ALL" ? "All types" : item.replaceAll("_", " ").toLowerCase()}
            </Link>
          ))}
          <Link
            href={`/community?${new URLSearchParams({ ...(query.type ? { type: query.type } : {}), ...(query.unanswered === "1" ? {} : { unanswered: "1" }) }).toString()}`}
            className={`rounded-full border px-3 py-1.5 transition-colors ${
              query.unanswered === "1" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"
            }`}
          >
            Unanswered
          </Link>
        </div>
        <Button asChild size="sm">
          <Link href="/community/new">
            <MessageSquarePlus className="size-4" aria-hidden /> New discussion
          </Link>
        </Button>
      </div>

      {!settings.postingEnabled ? (
        <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted-foreground">
          Community posting is temporarily closed by the moderators — reading continues as normal.
        </p>
      ) : null}

      {feed.total === 0 ? (
        <EmptyState
          icon={Rss}
          title="No discussions yet"
          description="Be the first to start a discussion — ask a question about a lesson, share a process insight, or open a topic in one of the spaces."
          note="Real activity only: nothing here is simulated."
        />
      ) : (
        <div className="space-y-3">
          {feed.items.map((thread) => (
            <ThreadCard key={thread.id} thread={thread} />
          ))}
        </div>
      )}

      {feed.pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-2 text-sm">
          {feed.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/community?${new URLSearchParams({ ...(type ? { type } : {}), ...(query.tag ? { tag: query.tag } : {}), ...(query.unanswered === "1" ? { unanswered: "1" } : {}), page: String(feed.page - 1) }).toString()}`}>Previous</Link>
            </Button>
          ) : null}
          <span className="text-muted-foreground">Page {feed.page} of {feed.pageCount}</span>
          {feed.page < feed.pageCount ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/community?${new URLSearchParams({ ...(type ? { type } : {}), ...(query.tag ? { tag: query.tag } : {}), ...(query.unanswered === "1" ? { unanswered: "1" } : {}), page: String(feed.page + 1) }).toString()}`}>Next</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
