import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { DashboardSidebar } from "@/components/dashboard/dashboard-sidebar";
import { StudyTimeTracker } from "@/components/dashboard/study-time-tracker";
import { UnverifiedEmailBanner } from "@/components/dashboard/unverified-email-banner";
import { MaintenanceBanner } from "@/components/shared/maintenance-banner";
import { requireAuthenticatedUser } from "@/lib/authorization";

/**
 * Authenticated student dashboard shell. `requireAuthenticatedUser` runs on
 * the server for every request — this layout cannot be reached by
 * unauthenticated users, regardless of what the client renders.
 *
 * The StudyTimeTracker is mounted here so platform study time is recorded on
 * every dashboard page (visible-tab seconds only; the server clamps and caps
 * every report).
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAuthenticatedUser("/dashboard");

  return (
    <SidebarProvider>
      <DashboardSidebar role={user.role} />
      <SidebarInset>
        <DashboardHeader user={user} />
        <MaintenanceBanner />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {!user.emailVerified ? (
            <div className="mb-6">
              <UnverifiedEmailBanner />
            </div>
          ) : null}
          {children}
        </main>
        <StudyTimeTracker />
      </SidebarInset>
    </SidebarProvider>
  );
}
