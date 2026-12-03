import Link from "next/link";
import { BellOff } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { MarkAllReadButton } from "@/components/dashboard/mark-all-read-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getNotificationsPage } from "@/modules/dashboard/queries";

export const metadata = { title: "Notifications — Nazbeen Academy" };

const PER_PAGE = 15;

const TYPE_LABELS: Record<string, string> = {
  WELCOME: "Welcome",
  COURSE_ENROLLMENT: "Course",
  LESSON_COMPLETION: "Lesson",
  LEARNING_GOALS: "Goals",
  SECURITY_ALERT: "Security",
  ANNOUNCEMENT: "Announcement",
};

const TYPE_STYLES: Record<string, string> = {
  SECURITY_ALERT: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
  LEARNING_GOALS: "bg-primary/15 text-primary ring-1 ring-primary/30",
};

/**
 * Notification center — the user's own notifications only (the query is
 * scoped to the session user id), with pagination.
 */
export default async function NotificationsPage(props: PageProps<"/dashboard/notifications">) {
  const user = await requireAuthenticatedUser("/dashboard/notifications");
  const searchParams = await props.searchParams;
  const page = Math.max(1, Number(searchParams.page ?? "1") || 1);

  const { items, total, unreadCount, totalPages } = await getNotificationsPage(user.id, page, PER_PAGE);
  const timeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description={`${unreadCount} unread of ${total} total. Every entry here is a real platform event for your account.`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Notifications" }]}
        actions={total > 0 ? <MarkAllReadButton /> : undefined}
      />


      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <BellOff className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-foreground">No notifications yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Security alerts, goal completions and platform announcements will appear here — only real events, never marketing noise.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((notification) => (
            <li
              key={notification.id}
              className={cn(
                "rounded-xl border border-border bg-card p-4",
                !notification.readAt && "border-primary/40 bg-primary/5",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={cn("text-sm", notification.readAt ? "text-muted-foreground" : "font-semibold text-foreground")}>
                      {notification.title}
                    </p>
                    <Badge variant="secondary" className={cn("text-[10px]", TYPE_STYLES[notification.type])}>
                      {TYPE_LABELS[notification.type] ?? notification.type}
                    </Badge>
                    {!notification.readAt ? (
                      <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                        New
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{notification.message}</p>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {timeFormatter.format(notification.createdAt)}
                  </p>
                </div>
                {notification.actionUrl ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link href={notification.actionUrl}>Open</Link>
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 ? (
        <nav className="flex items-center justify-between" aria-label="Pagination">
          {page > 1 ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/dashboard/notifications?page=${page - 1}`}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/dashboard/notifications?page=${page + 1}`}>Next</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
