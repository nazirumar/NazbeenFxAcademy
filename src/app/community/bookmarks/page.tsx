import Link from "next/link";
import { BookmarkX } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listBookmarks } from "@/modules/community/interactions";

interface BookmarksPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Bookmarked discussions (workspace view of saved content). */
export default async function BookmarksPage({ searchParams }: BookmarksPageProps) {
  const user = await requireAuthenticatedUser("/community/bookmarks");
  const query = await searchParams;
  const page = Number(query.page ?? "1") || 1;
  const bookmarks = await listBookmarks(user, page);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
      <PageHeader
        title="Bookmarks"
        description="Discussions you saved. Removing a bookmark does not affect anyone else — bookmarks are private to you."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Bookmarks" }]}
      />
      <CommunityNav active="/community/bookmarks" />

      {bookmarks.total === 0 ? (
        <EmptyState
          icon={BookmarkX}
          title="No bookmarks yet"
          description="Use the Bookmark button on any discussion to save it here for later revision."
        />
      ) : (
        <ul className="space-y-3">
          {bookmarks.items.map((bookmark) => (
            <li key={bookmark.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="text-xs text-muted-foreground">
                {bookmark.thread.space.name} · bookmarked {new Date(bookmark.createdAt).toLocaleDateString()}
              </div>
              <h2 className="mt-1 text-base font-semibold">
                <Link href={`/community/discussions/${bookmark.threadId}`} className="hover:text-primary hover:underline">
                  {bookmark.thread.title}
                </Link>
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {bookmark.thread.replyCount} reply(s) · {bookmark.thread.reactionCount} reaction(s)
              </p>
            </li>
          ))}
        </ul>
      )}

      {bookmarks.pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-2 text-sm">
          {page > 1 ? (
            <Link href={`/community/bookmarks?page=${page - 1}`} className="rounded-md border border-border px-3 py-1.5">Previous</Link>
          ) : null}
          <span className="text-muted-foreground">Page {page} of {bookmarks.pageCount}</span>
          {page < bookmarks.pageCount ? (
            <Link href={`/community/bookmarks?page=${page + 1}`} className="rounded-md border border-border px-3 py-1.5">Next</Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
