import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AdminHeader } from "@/components/admin/admin-header";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { MaintenanceBanner } from "@/components/shared/maintenance-banner";
import { requireMinimumRole } from "@/lib/authorization";

/**
 * Admin shell. Authorization is server-side and re-verified on every request:
 * the layout requires ADMIN rank or above (SUPER_ADMIN included). Instructors
 * and students are redirected to /access-denied — frontend UI state plays no
 * part in authorization.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireMinimumRole("ADMIN", "/admin");

  return (
    <SidebarProvider>
      <AdminSidebar />
      <SidebarInset>
        <AdminHeader user={user} />
        <MaintenanceBanner />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
