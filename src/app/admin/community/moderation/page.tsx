import { PageHeader } from "@/components/shared/page-header";
import { db } from "@/lib/db";

interface ModerationPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

const ACTION_LABELS: Record<string, string> = {
  REMOVE_THREAD: "Removed discussion",
  RESTORE_THREAD: "Restored discussion",
  REMOVE_POST: "Removed reply",
  RESTORE_POST: "Restored reply",
  PIN_THREAD: "Pinned discussion",
  UNPIN_THREAD: "Unpinned discussion",
  LOCK_THREAD: "Locked discussion",
  UNLOCK_THREAD: "Unlocked discussion",
  WARN_USER: "Warned member",
  SUSPEND_COMMUNITY_ACCESS: "Suspended community privileges",
  LIFT_COMMUNITY_SUSPENSION: "Lifted community suspension",
  BAN_USER: "Banned from community",
  UNBAN_USER: "Lifted community ban",
  DISMISS_REPORT: "Dismissed report",
};

/** Admin: moderation history (immutable rows; mirrored into the audit log). */
export default async function AdminModerationPage({ searchParams }: ModerationPageProps) {
  const query = await searchParams;
  const actions = await db.moderationAction.findMany({
    where: query.action ? { action: query.action as never } : {},
    include: {
      moderator: { select: { name: true } },
      targetUser: { select: { name: true, profile: { select: { username: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const kinds = Object.keys(ACTION_LABELS);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Moderation history"
        description="Every moderator action in order, with reasons. Rows are immutable and mirrored to the platform audit log."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Community", href: "/admin/community" }, { label: "Moderation history" }]}
      />
      <nav aria-label="Action filter" className="flex flex-wrap gap-2 text-xs">
        <a href="/admin/community/moderation" className={`rounded-full border px-3 py-1.5 ${!query.action ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}>All actions</a>
        {kinds.map((kind) => (
          <a
            key={kind}
            href={`/admin/community/moderation?action=${kind}`}
            className={`rounded-full border px-3 py-1.5 ${query.action === kind ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}
          >
            {ACTION_LABELS[kind]}
          </a>
        ))}
      </nav>

      {actions.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">
          No moderation actions recorded yet — the history fills as moderators work the report queue.
        </p>
      ) : (
        <ul className="space-y-2">
          {actions.map((action) => (
            <li key={action.id} className="rounded-xl border border-border bg-surface p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  <span className="font-semibold">{ACTION_LABELS[action.action] ?? action.action}</span>
                  <span className="text-muted-foreground"> by {action.moderator.name ?? "moderator"}</span>
                  {action.targetUser ? (
                    <span className="text-muted-foreground"> targeting {action.targetUser.profile?.username ?? action.targetUser.name}</span>
                  ) : null}
                </p>
                <span className="text-xs text-muted-foreground">{new Date(action.createdAt).toLocaleString()}</span>
              </div>
              {action.reason ? <p className="mt-1 text-xs text-muted-foreground">Reason: {action.reason}</p> : null}
              {action.threadId ? <p className="mt-1 text-xs text-muted-foreground">Thread: {action.threadId}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
