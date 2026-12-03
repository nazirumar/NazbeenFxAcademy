import Link from "next/link";
import { BellOff, ScrollText } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";

interface CommunityNotificationsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

const COMMUNITY_TYPES = [
  "COMMUNITY_REPLY",
  "COMMUNITY_MENTION",
  "COMMUNITY_ANSWER_ACCEPTED",
  "COMMUNITY_THREAD_ACTIVITY",
  "COMMUNITY_SPACE_ACTIVITY",
  "COMMUNITY_MODERATION",
] as const;

/**
 * Community notification center — the existing Notification rows filtered to
 * community types (the general /dashboard/notifications page still shows
 * everything). Notifications exist only for real events.
 */
export default async function CommunityNotificationsPage({ searchParams }: CommunityNotificationsPageProps) {
  const user = await requireAuthenticatedUser("/community/notifications");
  const query = await searchParams;
  const page = Number(query.page ?? "1") || 1;
  const pageSize = 20;

  const where = { userId: user.id, type: { in: [...COMMUNITY_TYPES] } };
  const total = await db.notification.count({ where });
  const items = await db.notification.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <PageHeader
        title="Community notifications"
        description="Replies, mentions, accepted answers, followed activity and moderation notices. Delivery respects your notify-community preference."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Notifications" }]}
      />
      <CommunityNav active="/community/notifications" />

      {total === 0 ? (
        <EmptyState
          icon={BellOff}
          title="No community notifications yet"
          description="When someone replies to your post, mentions you, or a discussion you follow gets a new reply, it appears here."
          note="Preferences: /dashboard/settings — community notifications can be switched off."
        />
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className={`rounded-xl border p-4 ${item.readAt ? "border-border bg-surface" : "border-primary/50 bg-primary/5"}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="text-sm text-muted-foreground">{item.message}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString()}</p>
                </div>
                {item.actionUrl ? (
                  <Link href={item.actionUrl} className="shrink-0 text-sm text-primary underline-offset-4 hover:underline">
                    Open
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {total > pageSize ? (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-2 text-sm">
          {page > 1 ? (
            <Link href={`/community/notifications?page=${page - 1}`} className="rounded-md border border-border px-3 py-1.5">Previous</Link>
          ) : null}
          <span className="text-muted-foreground">Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span>
          {page < Math.ceil(total / pageSize) ? (
            <Link href={`/community/notifications?page=${page + 1}`} className="rounded-md border border-border px-3 py-1.5">Next</Link>
          ) : null}
        </nav>
      ) : null}

      <p className="text-xs text-muted-foreground">
        <ScrollText className="mr-1 inline size-3.5" aria-hidden />
        Moderation notices always reference the <Link href="/community/guidelines" className="underline">community guidelines</Link>.
      </p>
    </div>
  );
}
