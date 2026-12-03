import { PageHeader } from "@/components/shared/page-header";
import { ModerationQueue, type ReportRow } from "@/components/community/moderation-queue";
import { db } from "@/lib/db";

interface ReportsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Admin: report queue (OPEN by default; ALL shows resolved reports too). */
export default async function AdminReportsPage({ searchParams }: ReportsPageProps) {
  const query = await searchParams;
  const status = query.status === "ALL" || query.status === "ACTIONED" || query.status === "DISMISSED" ? query.status : "OPEN";

  // Reports deliberately carry no FK to threads/posts (report history must
  // survive content deletion, like the audit log) — titles are looked up
  // separately and rendered honestly when the content no longer exists.
  const reports = await db.communityReport.findMany({
    where: status === "ALL" ? {} : { status },
    include: {
      reporter: { select: { name: true, profile: { select: { username: true } } } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    take: 100,
  });
  const threadIds = [...new Set(reports.map((report) => report.threadId).filter((id): id is string => Boolean(id)))];
  const threads = await db.discussionThread.findMany({
    where: { id: { in: threadIds } },
    select: { id: true, title: true, status: true },
  });
  const threadById = new Map(threads.map((thread) => [thread.id, thread]));
  const reportedUserIds = [...new Set(reports.map((report) => report.reportedUserId).filter((id): id is string => Boolean(id)))];
  const reportedUsers = await db.user.findMany({
    where: { id: { in: reportedUserIds } },
    select: { id: true, name: true, profile: { select: { username: true } } },
  });
  const reportedUserById = new Map(reportedUsers.map((user) => [user.id, user]));

  const rows: ReportRow[] = reports.map((report) => ({
    id: report.id,
    targetType: report.targetType as "THREAD" | "POST" | "USER",
    targetId: report.targetId,
    threadId: report.threadId,
    postId: report.postId,
    reportedUserId: report.reportedUserId,
    reason: report.reason,
    details: report.details,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    reporterLabel: report.reporter.profile?.username ?? report.reporter.name ?? "unknown",
    threadTitle: report.threadId
      ? threadById.get(report.threadId)
        ? threadById.get(report.threadId)!.title
        : "[content no longer exists]"
      : null,
    reportedUserLabel: report.reportedUserId
      ? reportedUserById.get(report.reportedUserId)?.profile?.username ?? reportedUserById.get(report.reportedUserId)?.name ?? null
      : null,
    resolutionNote: report.resolutionNote,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Community reports"
        description="Review reports, dismiss them, or remove content and action members. Every decision is recorded in the moderation history and the audit log."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Community", href: "/admin/community" }, { label: "Reports" }]}
      />
      <nav aria-label="Report status filter" className="flex gap-2 text-sm">
        {(["OPEN", "ACTIONED", "DISMISSED", "ALL"] as const).map((item) => (
          <a
            key={item}
            href={`/admin/community/reports?status=${item}`}
            className={`rounded-full border px-3 py-1.5 ${status === item ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}
          >
            {item === "ALL" ? "All" : item.charAt(0) + item.slice(1).toLowerCase()}
          </a>
        ))}
      </nav>
      <ModerationQueue reports={rows} />
    </div>
  );
}
