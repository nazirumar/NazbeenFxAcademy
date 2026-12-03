"use client";

import { Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { NotificationDropdown } from "@/components/dashboard/notification-dropdown";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { UserMenu } from "@/components/shared/user-menu";
import type { SessionUser } from "@/types/auth";

/**
 * Dashboard header: sidebar trigger, honest search placeholder, the live
 * notification dropdown, theme toggle and the profile menu.
 */
export function DashboardHeader({ user }: { user: SessionUser }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur">
      <SidebarTrigger aria-label="Toggle sidebar" />
      <Separator orientation="vertical" className="mr-1 h-5!" />
      <Button
        variant="outline"
        aria-label="Search the academy (placeholder)"
        className="hidden h-8 w-56 justify-start gap-2 font-normal text-muted-foreground sm:flex md:w-72"
        onClick={() =>
          toast.info("Search is a placeholder for now", {
            description: "Full-text search across courses and your journal ships in a later phase.",
          })
        }
      >
        <Search className="size-4" aria-hidden="true" />
        <span className="text-sm">Search the academy…</span>
      </Button>
      <div className="ml-auto flex items-center gap-1.5">
        <NotificationDropdown />
        <ThemeToggle />
        <UserMenu user={user} />
      </div>
    </header>
  );
}
