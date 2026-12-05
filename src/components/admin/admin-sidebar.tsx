"use client";

import type { ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Compass,
  CreditCard,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Route,
  ScrollText,
  SlidersHorizontal,
  Users,
  Cpu,
  Megaphone,
  ShieldCheck,
  FolderTree,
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
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { ADMIN_NAV } from "@/config/navigation";

const itemIcons: Record<string, ComponentType<{ className?: string }>> = {
  "/admin": LayoutDashboard,
  "/admin/students": Users,
  "/admin/categories": FolderTree,
  "/admin/instructors": GraduationCap,
  "/admin/courses": BookOpen,
  "/admin/lessons": FileText,
  "/admin/learning/paths": Route,
  "/admin/memberships": GraduationCap,
  "/admin/payments": CreditCard,
  "/admin/community": Megaphone,
  "/admin/ai-settings": Cpu,
  "/admin/platform-settings": SlidersHorizontal,
  "/admin/audit-logs": ScrollText,
};

/** Admin sections that have no data yet (honest badge, not a fake count). */
const plannedSections = new Set([
  "/admin/courses",
  "/admin/lessons",
  "/admin/learning/paths",
  "/admin/memberships",
  "/admin/payments",
  "/admin/community",
]);

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="px-2 py-1">
          <Logo href="/admin" />
        </div>
        <div className="mx-2 mb-1 flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1.5 ring-1 ring-primary/25">
          <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
          <span className="text-[11px] font-semibold tracking-wide text-primary uppercase">
            Admin area
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Platform</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {ADMIN_NAV.map((item) => {
                const Icon = itemIcons[item.href] ?? Compass;
                const active =
                  item.href === "/admin"
                    ? pathname === "/admin"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                      <Link href={item.href}>
                        <Icon className="size-4" aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                    {plannedSections.has(item.href) ? (
                      <SidebarMenuBadge className="text-[10px] text-muted-foreground">
                        planned
                      </SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <p className="mx-2 mb-2 text-[11px] leading-snug text-muted-foreground">
          Role checks are enforced server-side on every request.
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
