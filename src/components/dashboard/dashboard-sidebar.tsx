"use client";

import type { ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  UserCheck2,
  Users2,
  BookOpen,
  Bot,
  CandlestickChart,
  ChartLine,
  CircleHelp,
  Compass,
  FileText,
  Layers,
  LayoutDashboard,
  LibraryBig,
  ListChecks,
  MessagesSquare,
  Milestone,
  NotebookPen,
  Newspaper,
  Route,
  Settings,
  UserRound,
  Users,
} from "lucide-react";
import { Logo } from "@/components/shared/logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { DASHBOARD_NAV } from "@/config/navigation";

const itemIcons: Record<string, ComponentType<{ className?: string }>> = {
  "/dashboard": LayoutDashboard,
  "/dashboard/learning": BookOpen,
  "/dashboard/mentorship": Users2,
  "/dashboard/instructors": UserCheck2,
  "/dashboard/learning-paths": Route,
  "/dashboard/market-lab": ChartLine,
  "/dashboard/market-replay": CandlestickChart,
  "/dashboard/news": Newspaper,
  "/dashboard/journal": NotebookPen,
  "/dashboard/journal/strategies": LibraryBig,
  "/dashboard/tutor": Bot,
  "/dashboard/tutor/chat": MessagesSquare,
  "/dashboard/tutor/topics": LibraryBig,
  "/dashboard/tutor/quiz": ListChecks,
  "/dashboard/tutor/flashcards": Layers,
  "/dashboard/tutor/roadmap": Milestone,
  "/community": Users,
  "/dashboard/notifications": Bell,
  "/dashboard/settings": Settings,
  "/dashboard/help": CircleHelp,
  "/dashboard/profile": UserRound,
  "/resources": FileText,
};

export function DashboardSidebar() {
  const pathname = usePathname();

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="px-2 py-1">
          <Logo href="/dashboard" />
        </div>
      </SidebarHeader>
      <SidebarContent>
        {DASHBOARD_NAV.map((section) => (
          <SidebarGroup key={section.id}>
            <SidebarGroupLabel>{section.id === "main" ? "Academy" : "Account"}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => {
                  const Icon = itemIcons[item.href] ?? Compass;
                  const active =
                    item.href === "/dashboard"
                      ? pathname === "/dashboard"
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <Link href={item.href}>
                          <Icon className="size-4" aria-hidden="true" />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <div className="mx-2 mb-2 rounded-lg border border-border bg-card/60 px-3 py-2.5">
          <p className="text-xs font-medium text-foreground">Observer plan</p>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            Free tier · practice tools open as they ship
          </p>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
