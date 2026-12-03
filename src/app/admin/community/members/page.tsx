import { PageHeader } from "@/components/shared/page-header";
import { MemberAdmin, type MemberRow } from "@/components/community/member-admin";
import { db } from "@/lib/db";

/** Admin: community members — conduct management with real activity counts. */
export default async function AdminMembersPage() {
  const profiles = await db.profile.findMany({
    where: { user: { status: "ACTIVE" } },
    include: {
      user: { select: { id: true, name: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });

  const userIds = profiles.map((profile) => profile.userId);
  const threadCounts = await db.discussionThread.groupBy({
    by: ["authorId"],
    where: { authorId: { in: userIds } },
    _count: { id: true },
  });
  const postCounts = await db.discussionPost.groupBy({
    by: ["authorId"],
    where: { authorId: { in: userIds } },
    _count: { id: true },
  });
  const openReports = await db.communityReport.groupBy({
    by: ["reportedUserId"],
    where: { reportedUserId: { in: userIds }, status: "OPEN" },
    _count: { id: true },
  });
  const threadByUser = new Map(threadCounts.map((row) => [row.authorId, row._count.id]));
  const postByUser = new Map(postCounts.map((row) => [row.authorId, row._count.id]));
  const reportsByUser = new Map(openReports.map((row) => [row.reportedUserId, row._count.id]));

  const members: MemberRow[] = profiles.map((profile) => ({
    userId: profile.userId,
    label: profile.displayName ?? profile.user.name ?? "Member",
    username: profile.username,
    communityStatus: profile.communityStatus,
    threadCount: threadByUser.get(profile.userId) ?? 0,
    postCount: postByUser.get(profile.userId) ?? 0,
    openReportCount: reportsByUser.get(profile.userId) ?? 0,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Community members"
        description="Warn, suspend community privileges or ban members. Bans require an admin. Every action is audited and the member is notified where applicable."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Community", href: "/admin/community" }, { label: "Members" }]}
      />
      <MemberAdmin members={members} />
    </div>
  );
}
