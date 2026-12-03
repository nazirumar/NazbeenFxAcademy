import Link from "next/link";
import { AlertTriangle, FileClock, LayoutList, Settings, UsersRound } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { db } from "@/lib/db";

const LINKS = [
  { href: "/admin/community/spaces", label: "Spaces", icon: LayoutList, description: "Create, edit, reorder, archive and configure spaces." },
  { href: "/admin/community/reports", label: "Reports", icon: AlertTriangle, description: "Review the moderator queue and resolve reports." },
  { href: "/admin/community/moderation", label: "Moderation history", icon: FileClock, description: "Every moderator action with its reason — also mirrored to the audit log." },
  { href: "/admin/community/members", label: "Members", icon: UsersRound, description: "Warn, suspend community privileges or ban (admin) members." },
  { href: "/admin/community/settings", label: "Settings", icon: Settings, description: "Posting toggle and community guidelines content." },
] as const;

/** Admin community overview — real counts only. */
export default async function AdminCommunityPage() {
  const [spaces, threads, posts, openReports, actions] = await Promise.all([
    db.communitySpace.count(),
    db.discussionThread.count(),
    db.discussionPost.count(),
    db.communityReport.count({ where: { status: "OPEN" } }),
    db.moderationAction.count(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Community"
        description="Moderation, spaces and member conduct for the student community."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Community" }]}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Spaces", value: spaces },
          { label: "Discussions", value: threads },
          { label: "Replies", value: posts },
          { label: "Open reports", value: openReports },
          { label: "Moderation actions", value: actions },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <p className="text-2xl font-semibold tabular-nums">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {openReports > 0 ? (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {openReports} open report(s) — <Link href="/admin/community/reports" className="underline">review the queue</Link>.
        </p>
      ) : null}

      <ul className="grid gap-3 sm:grid-cols-2">
        {LINKS.map((link) => (
          <li key={link.href} className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold">
              <Link href={link.href} className="hover:text-primary hover:underline">{link.label}</Link>
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{link.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
