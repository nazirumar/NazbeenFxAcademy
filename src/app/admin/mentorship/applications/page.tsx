import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { ProgramApplicationControls } from "@/components/instructors/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { listProgramApplicationsForAdmin } from "@/modules/mentorship/programs";

export const metadata = { title: "Mentorship applications — Admin" };

export default async function AdminMentorshipApplicationsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/mentorship/applications");
  const result = await listProgramApplicationsForAdmin(admin);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Mentorship applications"
        description="Accepting an application creates the enrollment transactionally — capacity can never be overfilled, even under concurrent accepts."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Mentorship", href: "/admin/mentorship" }, { label: "Applications" }]}
      />
      {result.ok && result.data.length > 0 ? (
        <ul className="space-y-3">
          {result.data.map((application) => (
            <li key={application.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{application.applicantName}</span>
                    <Badge variant={application.status === "ACCEPTED" ? "default" : application.status === "REJECTED" ? "destructive" : "secondary"} className="font-normal">
                      {application.status.toLowerCase()}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{application.applicantEmail} · {application.programTitle} · applied {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(application.createdAt)}</p>
                  <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{application.motivation}</p>
                  {application.reviewNote ? <p className="mt-1 text-xs text-muted-foreground">Review note: {application.reviewNote}</p> : null}
                </div>
                <ProgramApplicationControls applicationId={application.id} status={application.status} />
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
