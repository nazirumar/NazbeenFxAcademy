import Link from "next/link";
import { BadgeCheck, Lock, MessageSquare, Pin, Reply } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ThreadListItem } from "@/modules/community/threads";

const TYPE_LABELS: Record<string, string> = {
  GENERAL: "Discussion",
  QUESTION: "Question",
  EDUCATIONAL_ANALYSIS: "Educational analysis",
  STRATEGY_DISCUSSION: "Strategy discussion",
  ANNOUNCEMENT: "Announcement",
  COURSE_QUESTION: "Course question",
};

function authorLabel(thread: ThreadListItem): string {
  const profile = thread.author.profile;
  return profile?.username ?? profile?.displayName ?? thread.author.id.slice(0, 6);
}

/** Discussion card (server component) — real counts only, no invented metrics. */
export function ThreadCard({ thread }: { thread: ThreadListItem }) {
  const isQuestion = thread.type === "QUESTION";
  return (
    <article className="rounded-xl border border-border bg-surface p-4 transition-colors hover:border-primary/40">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary" className="font-normal">
          {TYPE_LABELS[thread.type] ?? thread.type}
        </Badge>
        <Link href={`/community/spaces/${thread.space.slug}`} className="hover:text-foreground hover:underline">
          {thread.space.name}
        </Link>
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
        {thread.courseId ? <span className="inline-flex items-center gap-1">Course discussion</span> : null}
      </div>
      <h3 className="mt-2 text-base font-semibold leading-snug">
        <Link href={`/community/discussions/${thread.id}`} className="hover:text-primary hover:underline">
          {thread.title}
        </Link>
      </h3>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Link
          href={thread.author.profile?.username ? `/community/u/${thread.author.profile.username}` : "/community"}
          className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
        >
          @{authorLabel(thread)}
        </Link>
        <span>{new Date(thread.lastPostAt ?? thread.createdAt).toLocaleDateString()}</span>
        <span className="inline-flex items-center gap-1">
          {isQuestion && thread.acceptedPostId ? (
            <>
              <BadgeCheck className="size-3.5 text-primary" aria-hidden /> Answered
            </>
          ) : (
            <>
              <Reply className="size-3.5" aria-hidden /> {thread.replyCount} {thread.replyCount === 1 ? "reply" : "replies"}
            </>
          )}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageSquare className="size-3.5" aria-hidden /> {thread.reactionCount} {thread.reactionCount === 1 ? "reaction" : "reactions"}
        </span>
        {thread.tags.slice(0, 3).map((tag) => (
          <Link key={tag} href={`/community/search?tag=${encodeURIComponent(tag)}`} className="hover:text-foreground hover:underline">
            #{tag}
          </Link>
        ))}
      </div>
    </article>
  );
}
