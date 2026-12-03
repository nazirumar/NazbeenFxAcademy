"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { BadgeCheck, Flag, Pencil, Reply, Trash2, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  acceptAnswerAction, createReplyAction, editReplyAction, deleteReplyAction,
  setReactionAction, createReportAction, blockUserAction,
} from "@/modules/community/actions";
import { REPORT_REASONS } from "@/components/community/thread-interactions";

export interface ReplyView {
  id: string;
  parentPostId: string | null;
  depth: number;
  bodyHtml: string;
  bodyMd: string;
  authorId: string;
  authorUsername: string | null;
  authorDisplayName: string | null;
  createdAt: string;
  editedAt: string | null;
  acceptedAt: string | null;
  isMine: boolean;
  reactionCount: number;
  myReaction: string | null;
}

interface ReplyThreadProps {
  threadId: string;
  threadType: string;
  threadLocked: boolean;
  posts: ReplyView[];
  canInteract: boolean;
  canAccept: boolean;
  isModerator: boolean;
}

/**
 * Threaded replies (client). The tree is assembled from a flat list with a
 * hard depth cap (MAX_REPLY_DEPTH, enforced server-side) — rendering can
 * never recurse unboundedly, and a missing parent renders as a top-level
 * reply rather than disappearing.
 */
export function ReplyThread(props: ReplyThreadProps) {
  const childrenByParent = useMemo(() => {
    const map = new Map<string, ReplyView[]>();
    const roots: ReplyView[] = [];
    const byId = new Map(props.posts.map((post) => [post.id, post]));
    for (const post of props.posts) {
      if (post.parentPostId && byId.has(post.parentPostId)) {
        const list = map.get(post.parentPostId) ?? [];
        list.push(post);
        map.set(post.parentPostId, list);
      } else {
        roots.push({ ...post, parentPostId: null, depth: 0 });
      }
    }
    return { map, roots };
  }, [props.posts]);

  const [replyTo, setReplyTo] = useState<string | null>(null);

  return (
    <section aria-label="Replies" className="space-y-4">
      <h2 className="text-lg font-semibold">Replies ({props.posts.length})</h2>
      {!props.threadLocked ? (
        props.canInteract ? (
          <ReplyComposer threadId={props.threadId} onDone={() => undefined} />
        ) : (
          <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted-foreground">
            Replying requires active community access.
          </p>
        )
      ) : (
        <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted-foreground">
          This discussion is locked — replies are closed.
        </p>
      )}

      {props.posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No replies yet.</p>
      ) : (
        <ul className="space-y-4">
          {childrenByParent.roots.map((post) => (
            <li key={post.id}>
              <ReplyItem
                post={post}
                childPosts={childrenByParent.map.get(post.id) ?? []}
                childrenByParent={childrenByParent.map}
                threadId={props.threadId}
                threadType={props.threadType}
                canInteract={props.canInteract && !props.threadLocked}
                canAccept={props.canAccept}
                isModerator={props.isModerator}
                replyTo={replyTo}
                setReplyTo={setReplyTo}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReplyItem(props: {
  post: ReplyView;
  childPosts: ReplyView[];
  childrenByParent: Map<string, ReplyView[]>;
  threadId: string;
  threadType: string;
  canInteract: boolean;
  canAccept: boolean;
  isModerator: boolean;
  replyTo: string | null;
  setReplyTo: (id: string | null) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(props.post.bodyMd);
  const [reacting, setReacting] = useState<string | null>(props.post.myReaction);
  const [reactionCount, setReactionCount] = useState(props.post.reactionCount);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("SPAM");

  const react = (kind: string | null) => {
    if (!props.canInteract) return;
    startTransition(async () => {
      const result = await setReactionAction({
        targetType: "POST",
        targetId: props.post.id,
        reaction: (kind as "HELPFUL" | "INSIGHTFUL" | "SUPPORT" | null),
        threadId: props.threadId,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setReacting(result.data.reaction);
      setReactionCount(result.data.count);
    });
  };

  const accept = (postId: string | null) => {
    startTransition(async () => {
      const result = await acceptAnswerAction({ threadId: props.threadId, postId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(postId ? "Answer accepted." : "Acceptance cleared.");
    });
  };

  const remove = () => {
    startTransition(async () => {
      const result = await deleteReplyAction({ postId: props.post.id, threadId: props.threadId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Reply deleted.");
    });
  };

  const saveEdit = () => {
    startTransition(async () => {
      const result = await editReplyAction({ postId: props.post.id, body: editBody, threadId: props.threadId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Reply updated.");
      setEditing(false);
    });
  };

  const submitReport = () => {
    startTransition(async () => {
      const result = await createReportAction({
        targetType: "POST",
        targetId: props.post.id,
        reason: reportReason as "SPAM",
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Report submitted — moderators will review it.");
      setReportOpen(false);
    });
  };

  const blockAuthor = () => {
    startTransition(async () => {
      const result = await blockUserAction(props.post.authorId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Member blocked — their content is now hidden from you.");
    });
  };

  const authorLabel = props.post.authorUsername ?? props.post.authorDisplayName ?? "member";

  return (
    <div
      id={`post-${props.post.id}`}
      className={`rounded-xl border p-4 ${
        props.post.acceptedAt ? "border-primary/60 bg-primary/5" : "border-border bg-surface"
      }`}
      style={{ marginInlineStart: `${Math.min(props.post.depth, 4) * 20}px` }}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {props.post.acceptedAt ? (
          <span className="inline-flex items-center gap-1 font-medium text-primary">
            <BadgeCheck className="size-4" aria-hidden /> Accepted answer
          </span>
        ) : null}
        <Link href={`/community/u/${props.post.authorUsername ?? ""}`} className="hover:text-foreground hover:underline">
          @{authorLabel}
        </Link>
        <span>{new Date(props.post.createdAt).toLocaleString()}</span>
        {props.post.editedAt ? <span>(edited)</span> : null}
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <Textarea aria-label="Edit reply" value={editBody} onChange={(event) => setEditBody(event.target.value)} rows={5} />
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={pending} onClick={saveEdit}>Save</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div
          className="prose-sm mt-2 space-y-2 text-sm [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-secondary [&_code]:px-1 [&_img]:max-w-full [&_li]:ml-4 [&_li]:list-disc [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:bg-secondary [&_pre]:p-2"
          // Stored HTML was sanitized server-side at write time (sanitize-html
          // allowlist) — raw user HTML can never reach this attribute.
          dangerouslySetInnerHTML={{ __html: props.post.bodyHtml }}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {props.canInteract ? (
          <>
            {(["HELPFUL", "INSIGHTFUL", "SUPPORT"] as const).map((kind) => (
              <Button
                key={kind}
                type="button"
                size="sm"
                variant={reacting === kind ? "default" : "outline"}
                disabled={pending}
                onClick={() => react(reacting === kind ? null : kind)}
                aria-pressed={reacting === kind}
                className="h-7 px-2"
              >
                {kind.charAt(0) + kind.slice(1).toLowerCase()}
                {reacting === kind ? <span className="ml-1 tabular-nums">{reactionCount}</span> : null}
              </Button>
            ))}
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={pending} onClick={() => props.setReplyTo(props.post.id)}>
              <Reply className="size-3.5" aria-hidden /> Reply
            </Button>
          </>
        ) : (
          <span className="text-muted-foreground">{reactionCount} reaction(s)</span>
        )}

        {props.canAccept && props.threadType === "QUESTION" ? (
          props.post.acceptedAt ? (
            <Button type="button" size="sm" variant="outline" className="h-7 px-2" disabled={pending} onClick={() => accept(null)}>
              Clear acceptance
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" className="h-7 px-2" disabled={pending} onClick={() => accept(props.post.id)}>
              <BadgeCheck className="size-3.5" aria-hidden /> Accept answer
            </Button>
          )
        ) : null}

        {props.post.isMine ? (
          <>
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setEditBody(props.post.bodyMd); setEditing(true); }}>
              <Pencil className="size-3.5" aria-hidden /> Edit
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-destructive" disabled={pending} onClick={remove}>
              <Trash2 className="size-3.5" aria-hidden /> Delete
            </Button>
          </>
        ) : null}

        {props.canInteract && !props.post.isMine ? (
          <>
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={blockAuthor}>
              <UserX className="size-3.5" aria-hidden /> Block
            </Button>
            {reportOpen ? (
              <span className="inline-flex items-center gap-1">
                <select
                  aria-label="Report reason"
                  value={reportReason}
                  onChange={(event) => setReportReason(event.target.value)}
                  className="rounded-md border border-border bg-background px-1 py-0.5 text-xs"
                >
                  {REPORT_REASONS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2" disabled={pending} onClick={submitReport}>
                  Submit
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setReportOpen(false)}>Cancel</Button>
              </span>
            ) : (
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setReportOpen(true)}>
                <Flag className="size-3.5" aria-hidden /> Report
              </Button>
            )}
          </>
        ) : null}
      </div>

      {props.childPosts.length > 0 ? (
        <ul className="mt-3 space-y-3">
          {props.childPosts.map((child) => (
            <li key={child.id}>
              <ReplyItem
                post={child}
                childPosts={props.childrenByParent.get(child.id) ?? []}
                childrenByParent={props.childrenByParent}
                threadId={props.threadId}
                threadType={props.threadType}
                canInteract={props.canInteract}
                canAccept={props.canAccept}
                isModerator={props.isModerator}
                replyTo={props.replyTo}
                setReplyTo={props.setReplyTo}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {props.replyTo === props.post.id && props.canInteract ? (
        <div className="mt-3">
          <ReplyComposer
            threadId={props.threadId}
            parentPostId={props.post.id}
            onDone={() => props.setReplyTo(null)}
          />
        </div>
      ) : null}
    </div>
  );
}

function ReplyComposer(props: { threadId: string; parentPostId?: string; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [body, setBody] = useState("");

  const submit = () => {
    if (body.trim().length < 10) {
      toast.error("Reply must be at least 10 characters.");
      return;
    }
    startTransition(async () => {
      const result = await createReplyAction({
        threadId: props.threadId,
        body,
        parentPostId: props.parentPostId ?? null,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Reply posted.");
      setBody("");
      props.onDone();
    });
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <Textarea
        aria-label={props.parentPostId ? "Write a nested reply" : "Write a reply"}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        rows={4}
        placeholder="Markdown supported. Share your reasoning, examples or questions."
      />
      <div className="mt-2 flex justify-end">
        <Button type="button" size="sm" disabled={pending} onClick={submit}>
          {pending ? "Posting…" : "Post reply"}
        </Button>
      </div>
    </div>
  );
}
