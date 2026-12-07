import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { DashboardSidebar } from "@/components/dashboard/dashboard-sidebar";
import { MaintenanceBanner } from "@/components/shared/maintenance-banner";
import { requireMinimumRole } from "@/lib/authorization";

/**
 * Instructor workspace layout (Phase 11) — requires INSTRUCTOR rank or
 * above (MODERATOR/ADMIN/SUPER_ADMIN pass by hierarchy). Instructors manage
 * only sessions they are assigned to; the service layer enforces ownership
 * on every mutation.
 *
 * It reuses the dashboard shell so every authoring page keeps the same
 * sidebar, header and "back to academy" navigation as the rest of the app.
 */
export default async function InstructorLayout({ children }: { children: ReactNode }) {
  const user = await requireMinimumRole("INSTRUCTOR", "/instructor");

  return (
    <SidebarProvider>
      <DashboardSidebar role={user.role} />
      <SidebarInset>
        <DashboardHeader user={user} />
        <MaintenanceBanner />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
