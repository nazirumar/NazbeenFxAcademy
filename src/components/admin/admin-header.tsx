"use client";

import { ShieldCheck } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { UserMenu } from "@/components/shared/user-menu";
import type { SessionUser } from "@/types/auth";

export function AdminHeader({ user }: { user: SessionUser }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur">
      <SidebarTrigger aria-label="Toggle admin sidebar" />
      <Separator orientation="vertical" className="mr-1 h-5!" />
      <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
        Platform administration
      </span>
      <div className="ml-auto flex items-center gap-1.5">
        <ThemeToggle />
        <UserMenu user={user} />
      </div>
    </header>
  );
}
