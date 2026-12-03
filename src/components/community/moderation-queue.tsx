"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  resolveReportAction, moderateThreadAction, moderateMemberAction,
} from "@/modules/community/actions";

export interface ReportRow {
  id: string;
  targetType: "THREAD" | "POST" | "USER";
  targetId: string;
  threadId: string | null;
  postId: string | null;
  reportedUserId: string | null;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
  reporterLabel: string;
  threadTitle: string | null;
  reportedUserLabel: string | null;
  resolutionNote: string | null;
}

const REASONS: Record<string, string> = {
  SPAM: "Spam",
  SCAM: "Scam",
  HARASSMENT: "Harassment",
  ABUSIVE_CONTENT: "Abusive content",
  MISLEADING_FINANCIAL_CLAIMS: "Misleading financial claims",
  PRIVACY_VIOLATION: "Privacy violation",
  INAPPROPRIATE_CONTENT: "Inappropriate content",
  OTHER: "Other",
};

const ACTIONS: { value: string; label: string; needsUser?: boolean }[] = [
  { value: "DISMISS", label: "Dismiss report" },
  { value: "REMOVE_THREAD", label: "Remove discussion", needsUser: false },
  { value: "REMOVE_POST", label: "Remove reply", needsUser: false },
  { value: "WARN_USER", label: "Warn member", needsUser: true },
  { value: "SUSPEND_COMMUNITY_ACCESS", label: "Suspend community privileges", needsUser: true },
  { value: "BAN_USER", label: "Ban from community (admin)", needsUser: true },
];

/** Moderator report queue (client) — every action is audited server-side. */
export function ModerationQueue({ reports }: { reports: ReportRow[] }) {
  const [pending, startTransition] = useTransition();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actions, setActions] = useState<Record<string, string>>({});
  const [closed, setClosed] = useState<Set<string>>(new Set());

  const resolve = (report: ReportRow) => {
    const actionKind = actions[report.id] ?? "DISMISS";
    startTransition(async () => {
      if (actionKind === "DISMISS") {
        const result = await resolveReportAction({
          reportId: report.id,
          resolutionNote: notes[report.id] || undefined,
          actionKind: "DISMISS",
        });
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        toast.success("Report dismissed.");
      } else if (actionKind === "REMOVE_THREAD" && report.threadId) {
        const result = await moderateThreadAction({ kind: "REMOVE", threadId: report.threadId, reason: notes[report.id] || undefined });
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        const resolved = await resolveReportAction({
          reportId: report.id,
          resolutionNote: notes[report.id] || undefined,
          actionKind: "REMOVE_THREAD",
          reason: notes[report.id] || undefined,
        });
        if (!resolved.ok) {
          toast.error(resolved.error.message);
          return;
        }
        toast.success("Discussion removed and report actioned.");
      } else if (actionKind === "REMOVE_POST" && report.postId && report.threadId) {
        // Post removal goes through the report path to keep counters consistent.
        const result = await resolveReportAction({
          reportId: report.id,
          resolutionNote: notes[report.id] || undefined,
          actionKind: "REMOVE_POST",
          reason: notes[report.id] || undefined,
        });
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        toast.success("Reply removed and report actioned.");
      } else if (report.reportedUserId) {
        const kind = actionKind as "WARN_USER";
        const result = await moderateMemberAction({
          userId: report.reportedUserId,
          kind: kind as "WARN_USER",
          reason: notes[report.id] || undefined,
        });
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        const resolved = await resolveReportAction({
          reportId: report.id,
          resolutionNote: notes[report.id] || undefined,
          actionKind: actionKind as "WARN_USER",
          reason: notes[report.id] || undefined,
        });
        if (!resolved.ok) {
          toast.error(resolved.error.message);
          return;
        }
        toast.success("Member actioned and report closed.");
      }
      setClosed((prev) => new Set([...prev, report.id]));
    });
  };

  if (reports.length === 0) {
    return <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">No reports in this view. The queue only fills when members submit reports.</p>;
  }

  return (
    <ul className="space-y-3">
      {reports.map((report) => (
        <li key={report.id} className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm">
              <span className="font-semibold">{REASONS[report.reason] ?? report.reason}</span>
              <span className="ml-2 text-muted-foreground">· {report.targetType.toLowerCase()} report</span>
              {report.status !== "OPEN" ? (
                <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-xs">{report.status}</span>
              ) : null}
            </div>
            <span className="text-xs text-muted-foreground">{new Date(report.createdAt).toLocaleString()}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Reported by @{report.reporterLabel}
            {report.reportedUserLabel ? <> · reported member @{report.reportedUserLabel}</> : null}
            {report.threadId ? <> ·{" "}
              <Link href={`/community/discussions/${report.threadId}`} className="underline" target="_blank">
                {report.threadTitle ?? "open discussion"}
              </Link>
            </> : null}
          </p>
          {report.details ? <p className="mt-2 rounded-md bg-secondary p-2 text-sm">{report.details}</p> : null}
          {report.resolutionNote ? <p className="mt-2 text-xs text-muted-foreground">Resolution: {report.resolutionNote}</p> : null}

          {report.status === "OPEN" && !closed.has(report.id) ? (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label={`Action for report ${report.id}`}
                  value={actions[report.id] ?? "DISMISS"}
                  onChange={(event) => setActions((prev) => ({ ...prev, [report.id]: event.target.value }))}
                  className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                >
                  {ACTIONS.filter((action) => action.needsUser !== true || report.reportedUserId).map((action) => (
                    <option key={action.value} value={action.value}>{action.label}</option>
                  ))}
                </select>
                <Textarea
                  aria-label={`Resolution note for report ${report.id}`}
                  value={notes[report.id] ?? ""}
                  onChange={(event) => setNotes((prev) => ({ ...prev, [report.id]: event.target.value }))}
                  placeholder="Reason / resolution note (recorded in the moderation history)"
                  rows={2}
                  className="max-w-xl"
                />
                <Button type="button" size="sm" disabled={pending} onClick={() => resolve(report)}>
                  <Check className="size-4" aria-hidden /> Apply
                </Button>
              </div>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function DismissHint() {
  return (
    <p className="text-xs text-muted-foreground">
      <X className="mr-1 inline size-3.5" aria-hidden />
      Dismissing keeps content up and records the review — re-reporting stays possible.
    </p>
  );
}
