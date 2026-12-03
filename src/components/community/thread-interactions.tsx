"use client";

import { useState, useTransition } from "react";
import { Bookmark, BellRing, Flag, Lock, LockOpen, Pin, PinOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  toggleBookmarkAction, toggleThreadFollowAction, setReactionAction, createReportAction,
} from "@/modules/community/actions";

const REACTIONS = [
  { kind: "HELPFUL", label: "Helpful" },
  { kind: "INSIGHTFUL", label: "Insightful" },
  { kind: "SUPPORT", label: "Support" },
] as const;

const REPORT_REASONS = [
  { value: "SPAM", label: "Spam" },
  { value: "SCAM", label: "Scam" },
  { value: "HARASSMENT", label: "Harassment" },
  { value: "ABUSIVE_CONTENT", label: "Abusive content" },
  { value: "MISLEADING_FINANCIAL_CLAIMS", label: "Misleading financial claims" },
  { value: "PRIVACY_VIOLATION", label: "Privacy violation" },
  { value: "INAPPROPRIATE_CONTENT", label: "Inappropriate content" },
  { value: "OTHER", label: "Other" },
] as const;

export interface ThreadInteractionsProps {
  threadId: string;
  reactionCount: number;
  myReaction: string | null;
  bookmarked: boolean;
  following: boolean;
  canInteract: boolean;
  isModerator: boolean;
  isAuthor: boolean;
  pinned: boolean;
  locked: boolean;
  onModerate?: (kind: "PIN" | "UNPIN" | "LOCK" | "UNLOCK" | "REMOVE") => void;
}

/**
 * Thread-level interactions (client): one reaction per member (changeable),
 * bookmark, follow, report. Moderation quick actions are passed through.
 */
export function ThreadInteractions(props: ThreadInteractionsProps) {
  const [pending, startTransition] = useTransition();
  const [reaction, setReaction] = useState<string | null>(props.myReaction);
  const [count, setCount] = useState(props.reactionCount);
  const [bookmarked, setBookmarked] = useState(props.bookmarked);
  const [following, setFollowing] = useState(props.following);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>("SPAM");
  const [reportDetails, setReportDetails] = useState("");

  const changeReaction = (kind: string | null) => {
    if (!props.canInteract) return;
    startTransition(async () => {
      const result = await setReactionAction({
        targetType: "THREAD",
        targetId: props.threadId,
        reaction: (kind as "HELPFUL" | "INSIGHTFUL" | "SUPPORT" | null),
        threadId: props.threadId,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      const previous = reaction ? 1 : 0;
      const next = result.data.reaction ? 1 : 0;
      setReaction(result.data.reaction);
      setCount((value) => value + (next - previous));
    });
  };

  const toggleBookmark = () => {
    startTransition(async () => {
      const result = await toggleBookmarkAction(props.threadId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setBookmarked(result.data.bookmarked);
      toast.success(result.data.bookmarked ? "Saved to bookmarks." : "Removed from bookmarks.");
    });
  };

  const toggleFollow = () => {
    startTransition(async () => {
      const result = await toggleThreadFollowAction(props.threadId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setFollowing(result.data.following);
      toast.success(result.data.following ? "Following — you will be notified of new replies." : "Unfollowed.");
    });
  };

  const submitReport = () => {
    startTransition(async () => {
      const result = await createReportAction({
        targetType: "THREAD",
        targetId: props.threadId,
        reason: reportReason as "SPAM",
        details: reportDetails.trim() || undefined,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Report submitted — moderators will review it.");
      setReportOpen(false);
      setReportDetails("");
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {props.canInteract ? (
        REACTIONS.map((item) => (
          <Button
            key={item.kind}
            type="button"
            variant={reaction === item.kind ? "default" : "outline"}
            size="sm"
            disabled={pending}
            onClick={() => changeReaction(reaction === item.kind ? null : item.kind)}
            aria-pressed={reaction === item.kind}
          >
            {item.label}
            <span className="ml-1 tabular-nums">{reaction === item.kind ? count : undefined}</span>
          </Button>
        ))
      ) : (
        <span className="text-xs text-muted-foreground">{count} reaction(s)</span>
      )}

      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={toggleBookmark} aria-pressed={bookmarked}>
        <Bookmark className="size-4" aria-hidden />
        {bookmarked ? "Bookmarked" : "Bookmark"}
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={toggleFollow} aria-pressed={following}>
        <BellRing className="size-4" aria-hidden />
        {following ? "Following" : "Follow"}
      </Button>

      {props.canInteract ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="sm">
              <Flag className="size-4" aria-hidden /> Report
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuLabel>Report this discussion</DropdownMenuLabel>
            {reportOpen ? (
              <div className="space-y-2 p-2">
                <select
                  aria-label="Report reason"
                  value={reportReason}
                  onChange={(event) => setReportReason(event.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                >
                  {REPORT_REASONS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <textarea
                  aria-label="Details (optional)"
                  value={reportDetails}
                  onChange={(event) => setReportDetails(event.target.value)}
                  placeholder="Optional details for the moderators"
                  rows={2}
                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                />
                <div className="flex gap-2">
                  <Button type="button" size="sm" disabled={pending} onClick={submitReport}>Submit report</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setReportOpen(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <DropdownMenuItem onSelect={() => setReportOpen(true)}>Choose a reason…</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {props.isModerator && props.onModerate ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm">Moderate</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => props.onModerate?.(props.pinned ? "UNPIN" : "PIN")}>
              {props.pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />}
              {props.pinned ? "Unpin" : "Pin"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => props.onModerate?.(props.locked ? "UNLOCK" : "LOCK")}>
              {props.locked ? <LockOpen className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />}
              {props.locked ? "Unlock" : "Lock"}
            </DropdownMenuItem>
            {!props.isAuthor ? (
              <DropdownMenuItem className="text-destructive" onSelect={() => props.onModerate?.("REMOVE")}>
                <Trash2 className="size-4" aria-hidden /> Remove discussion
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

export { REPORT_REASONS };
