"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { NotificationLiveSignal } from "@/components/dashboard/notification-live-signal";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  readAt: string | null;
  actionUrl: string | null;
  createdAt: string;
}

/**
 * Live notification dropdown backed by /api/me/notifications — real records
 * only, with an unread badge, mark-as-read and a link to the full center.
 */
export function NotificationDropdown() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const refreshTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/me/notifications?take=8&unread=0", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as {
        ok: boolean;
        data?: { items: NotificationItem[]; unreadCount: number };
      };
      if (body.ok && body.data) {
        setItems(body.data.items);
        setUnread(body.data.unreadCount);
      }
    } catch {
      // Silent: the bell simply shows its last known state.
    }
  }, []);

  useEffect(() => {
    // Defer the initial fetch off the render/effect path (react-hooks:
    // no setState within effect), then poll every 60 s.
    const initial = window.setTimeout(() => void refresh(), 0);
    refreshTimer.current = window.setInterval(() => void refresh(), 60_000);
    return () => {
      window.clearTimeout(initial);
      if (refreshTimer.current) window.clearInterval(refreshTimer.current);
    };
  }, [refresh]);

  async function markRead(id: string): Promise<void> {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
    );
    setUnread((u) => Math.max(0, u - 1));
    await fetch(`/api/me/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ read: true }),
    });
  }

  async function markAllRead(): Promise<void> {
    setLoading(true);
    await fetch("/api/me/notifications/read-all", { method: "POST" });
    await refresh();
    setLoading(false);
  }

  const timeFormatter = new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <>
      <NotificationLiveSignal onSignal={() => void refresh()} />
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : " (none unread)"}`}
            className="relative"
          >
            <Bell className="size-4.5" aria-hidden="true" />
            {unread > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white"
              >
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuLabel className="flex items-center justify-between">
            <span>Notifications</span>
            {unread > 0 ? (
              <button
                type="button"
                className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                onClick={() => void markAllRead()}
                disabled={loading}
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                Mark all read
              </button>
            ) : null}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              No notifications yet. Real platform events — goal completions, security alerts —
              appear here.
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    "border-b border-border/60 last:border-b-0",
                    !item.readAt && "bg-primary/5",
                  )}
                >
                  {item.actionUrl ? (
                    <Link
                      href={item.actionUrl}
                      className="block px-3 py-2.5 outline-none hover:bg-muted focus-visible:bg-muted"
                      onClick={() => {
                        if (!item.readAt) void markRead(item.id);
                        setOpen(false);
                      }}
                    >
                      <NotificationBody item={item} formatter={timeFormatter} />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="block w-full px-3 py-2.5 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                      onClick={() => {
                        if (!item.readAt) void markRead(item.id);
                      }}
                    >
                      <NotificationBody item={item} formatter={timeFormatter} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <DropdownMenuSeparator />
          <Link
            href="/dashboard/notifications"
            className="block px-3 py-2 text-center text-xs font-medium text-primary outline-none hover:underline focus-visible:underline"
          >
            View all notifications
          </Link>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function NotificationBody({
  item,
  formatter,
}: {
  item: NotificationItem;
  formatter: Intl.DateTimeFormat;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <p
          className={cn(
            "text-sm",
            item.readAt ? "font-normal text-muted-foreground" : "font-medium text-foreground",
          )}
        >
          {item.title}
        </p>
        {!item.readAt ? (
          <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />
        ) : null}
      </div>
      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.message}</p>
      <p className="mt-1 text-[10px] text-muted-foreground">
        {formatter.format(new Date(item.createdAt))}
      </p>
    </>
  );
}
