import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, Pin, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { ThreadInteractions, type ThreadInteractionsProps } from "@/components/community/thread-interactions";
import { ReplyThread, type ReplyView } from "@/components/community/reply-thread";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getThreadForViewer } from "@/modules/community/threads";
import { listPosts } from "@/modules/community/posts";
import { resolveCommunityGate } from "@/modules/community/access";
import { db } from "@/lib/db";
import type { SessionUser } from "@/types/auth";

interface DiscussionPageProps {
  params: Promise<{ id: string }>;
}

interface AuthorShape {
  id: string;
  name: string | null;
  profile: { username: string | null; displayName: string | null; avatarUrl: string | null } | null;
}

function authorLabel(author: AuthorShape | null | undefined): string {
  return author?.profile?.username ?? author?.profile?.displayName ?? author?.name ?? "member";
}

async function buildReplyViews(viewer: SessionUser, threadId: string): Promise<ReplyView[]> {
  const posts = await listPosts(viewer, threadId);
  const authorIds = [...new Set(posts.map((post) => post.authorId))];
  const authors = await db.user.findMany({
    where: { id: { in: authorIds } },
    select: { id: true, name: true, profile: { select: { username: true, displayName: true } } },
  });
  const authorById = new Map(authors.map((author) => [author.id, author]));
  const viewerReactions = await db.discussionReaction.findMany({
    where: { userId: viewer.id, targetType: "POST", postId: { in: posts.map((post) => post.id) } },
    select: { postId: true, reaction: true },
  });
  const reactionByPost = new Map(viewerReactions.map((row) => [row.postId, row.reaction]));
  const counts = await db.discussionReaction.groupBy({
    by: ["postId"],
    where: { targetType: "POST", postId: { in: posts.map((post) => post.id) } },
    _count: { id: true },
  });
  const countByPost = new Map(counts.map((row) => [row.postId, row._count.id]));
  return posts.map((post) => ({
    id: post.id,
    parentPostId: post.parentPostId,
    depth: post.depth,
    bodyHtml: post.bodyHtml,
    bodyMd: post.bodyMd,
    authorId: post.authorId,
    authorUsername: authorById.get(post.authorId)?.profile?.username ?? null,
    authorDisplayName: authorById.get(post.authorId)?.profile?.displayName ?? null,
    createdAt: post.createdAt.toISOString(),
    editedAt: post.editedAt?.toISOString() ?? null,
    acceptedAt: post.acceptedAt?.toISOString() ?? null,
    isMine: post.authorId === viewer.id,
    reactionCount: countByPost.get(post.id) ?? 0,
    myReaction: reactionByPost.get(post.id) ?? null,
  }));
}

/** Discussion detail — access re-verified server-side on every request. */
export default async function DiscussionPage({ params }: DiscussionPageProps) {
  const user = await requireAuthenticatedUser("/community");
  const { id } = await params;

  const result = await getThreadForViewer(user, id);
  if (!result.ok) notFound();
  const { thread, isModerator, isAuthor } = result.data;

  const gate = await resolveCommunityGate(user);
  const canInteract = gate.allowed && thread.status === "VISIBLE";
  const [posts, myReaction, bookmarked, follow, removedBy] = await Promise.all([
    buildReplyViews(user, thread.id),
    db.discussionReaction.findFirst({
      where: { userId: user.id, targetType: "THREAD", targetId: thread.id },
      select: { reaction: true },
    }),
    db.discussionBookmark.findUnique({
      where: { userId_threadId: { userId: user.id, threadId: thread.id } },
      select: { id: true },
    }),
    db.discussionFollow.findUnique({
      where: { userId_threadId: { userId: user.id, threadId: thread.id } },
      select: { id: true },
    }),
    thread.removedById
      ? db.user.findUnique({ where: { id: thread.removedById }, select: { name: true } })
      : Promise.resolve(null),
  ]);

  const removed = thread.status === "REMOVED";
  const interactions: Omit<ThreadInteractionsProps, "onModerate"> = {
    threadId: thread.id,
    reactionCount: thread.reactionCount,
    myReaction: myReaction?.reaction ?? null,
    bookmarked: bookmarked !== null,
    following: follow !== null,
    canInteract,
    isModerator,
    isAuthor,
    pinned: thread.pinned,
    locked: thread.locked,
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
      <PageHeader
        title={thread.title}
        description={undefined}
        crumbs={[
          { label: "Home", href: "/" },
          { label: "Community", href: "/community" },
          { label: thread.space.name, href: `/community/spaces/${thread.space.slug}` },
          { label: "Discussion" },
        ]}
      />
      <CommunityNav active="/community" />

      {removed ? (
        <p className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          This discussion was removed{removedBy?.name ? ` by ${removedBy.name}` : ""} and is only visible to moderators and the author.
        </p>
      ) : null}

      <article className="rounded-xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="font-normal">{thread.type.replaceAll("_", " ").toLowerCase()}</Badge>
          <Link
            href={thread.author.profile?.username ? `/community/u/${thread.author.profile.username}` : "/community"}
            className="hover:text-foreground hover:underline"
          >
            @{authorLabel(thread.author)}
          </Link>
          <span>{new Date(thread.createdAt).toLocaleString()}</span>
          {thread.pinned ? (
            <span className="inline-flex items-center gap-1 text-primary">
              <Pin className="size-3" aria-hidden /> Pinned
            </span>
          ) : null}
          {thread.locked ? (
            <span className="inline-flex items-center gap-1">
              <Lock className="size-3" aria-hidden /> Locked
            </span>
          ) : null}
          {thread.courseId ? <Badge variant="secondary">Course discussion</Badge> : null}
          {thread.lessonId ? <Badge variant="secondary">Lesson discussion</Badge> : null}
        </div>
        <div
          className="mt-4 space-y-3 text-sm leading-relaxed [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-secondary [&_code]:px-1 [&_h3]:mt-3 [&_h3]:text-base [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:font-semibold [&_img]:max-w-full [&_li]:ml-4 [&_li]:list-disc [&_ol>li]:list-decimal [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:bg-secondary [&_pre]:p-2 [&_table]:w-full [&_td]:border [&_td]:border-border [&_td]:px-2 [&_th]:border [&_th]:border-border [&_th]:px-2"
          // Sanitized server-side at write time (sanitize-html allowlist).
          dangerouslySetInnerHTML={{ __html: thread.bodyHtml }}
        />
        {thread.tags.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {thread.tags.map((tag: string) => (
              <Link key={tag} href={`/community/search?tag=${encodeURIComponent(tag)}`} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
                #{tag}
              </Link>
            ))}
          </div>
        ) : null}
        <div className="mt-4">
          <ThreadInteractions {...interactions} />
        </div>
      </article>

      <ReplyThread
        threadId={thread.id}
        threadType={thread.type}
        threadLocked={thread.locked || removed}
        posts={posts}
        canInteract={canInteract}
        canAccept={isAuthor || isModerator}
        isModerator={isModerator}
      />

      {!isAuthor && !isModerator && posts.length > 0 ? (
        <p className="text-center text-xs text-muted-foreground">
          <ShieldAlert className="mr-1 inline size-3.5" aria-hidden />
          Seeing something that breaks the guidelines? Use “Report” on the post —{" "}
          <Link href="/community/guidelines" className="underline">read the guidelines</Link>.
        </p>
      ) : null}
    </div>
  );
}
