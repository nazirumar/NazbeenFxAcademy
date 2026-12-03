"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { moderateMemberAction } from "@/modules/community/actions";

export interface MemberRow {
  userId: string;
  label: string;
  username: string | null;
  communityStatus: string;
  threadCount: number;
  postCount: number;
  openReportCount: number;
}

/** Admin member conduct management (client): warn / suspend / ban / lift. */
export function MemberAdmin({ members }: { members: MemberRow[] }) {
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const filtered = members.filter((member) => {
    if (!query) return true;
    const haystack = `${member.label} ${member.username ?? ""}`.toLowerCase();
    return haystack.includes(query.toLowerCase());
  });

  const act = (member: MemberRow, kind: "WARN_USER" | "SUSPEND_COMMUNITY_ACCESS" | "LIFT_COMMUNITY_SUSPENSION" | "BAN_USER" | "UNBAN_USER") => {
    startTransition(async () => {
      const result = await moderateMemberAction({
        userId: member.userId,
        kind,
        reason: reasons[member.userId] || undefined,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Action recorded and the member notified if applicable.");
    });
  };

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search members by name or @username…"
        aria-label="Search members"
        className="max-w-sm"
      />

      <ul className="space-y-2">
        {filtered.map((member) => (
          <li key={member.userId} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">
                  {member.label}
                  {member.username ? <span className="ml-1.5 text-xs text-muted-foreground">@{member.username}</span> : null}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Community status: {member.communityStatus} · {member.threadCount} discussion(s) · {member.postCount} reply(s)
                  {member.openReportCount > 0 ? ` · ${member.openReportCount} open report(s)` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Input
                  value={reasons[member.userId] ?? ""}
                  onChange={(event) => setReasons((prev) => ({ ...prev, [member.userId]: event.target.value }))}
                  placeholder="Reason (recorded)"
                  aria-label={`Reason for action on ${member.label}`}
                  className="h-8 w-48 text-xs"
                />
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => act(member, "WARN_USER")}>Warn</Button>
                {member.communityStatus === "ACTIVE" ? (
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => act(member, "SUSPEND_COMMUNITY_ACCESS")}>Suspend</Button>
                ) : member.communityStatus === "SUSPENDED" ? (
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => act(member, "LIFT_COMMUNITY_SUSPENSION")}>Lift suspension</Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => act(member, "UNBAN_USER")}>Lift ban</Button>
                )}
                {member.communityStatus !== "BANNED" ? (
                  <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => act(member, "BAN_USER")}>Ban</Button>
                ) : null}
              </div>
            </div>
          </li>
        ))}
        {filtered.length === 0 ? (
          <li className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">No members match that search.</li>
        ) : null}
      </ul>
    </div>
  );
}
