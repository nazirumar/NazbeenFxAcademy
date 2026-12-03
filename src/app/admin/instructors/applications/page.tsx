import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { ApplicationReviewControls } from "@/components/instructors/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { listApplicationsForAdmin } from "@/modules/instructors/applications";

export const metadata = { title: "Instructor applications — Admin" };

export default async function AdminApplicationsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/instructors/applications");
  const result = await listApplicationsForAdmin(admin);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructor applications"
        description="Review, request more information, approve or reject. Applicants can never decide their own application; every action is audited."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Instructors", href: "/admin/instructors" }, { label: "Applications" }]}
      />
      {result.ok && result.data.length > 0 ? (
        <ul className="space-y-3">
          {result.data.map((application) => (
            <li key={application.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{application.displayName}</span>
                    <Badge variant={application.status === "APPROVED" ? "default" : application.status === "REJECTED" ? "destructive" : "secondary"} className="font-normal">
                      {application.status.toLowerCase().replaceAll("_", " ")}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {application.fullName} · {application.email}
                    {application.submittedAt ? ` · submitted ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(application.submittedAt)}` : " · draft"}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">Expertise: {application.expertise}</p>
                  {application.requestedInfo ? <p className="mt-1 text-xs text-amber-300">Info requested: {application.requestedInfo}</p> : null}
                  {application.decisionReason ? <p className="mt-1 text-xs text-muted-foreground">Decision: {application.decisionReason}</p> : null}
                </div>
                <ApplicationReviewControls applicationId={application.id} status={application.status} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No applications yet.</p>
      )}
    </div>
  );
}
