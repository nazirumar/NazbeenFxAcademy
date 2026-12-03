import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { WithdrawApplicationButton } from "@/components/instructors/admin-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { myMentorshipApplications } from "@/modules/mentorship/programs";

export const metadata = { title: "My mentorship applications — Nazbeen Academy" };

export default async function MyApplicationsPage() {
  const user = await requireAuthenticatedUser("/dashboard/mentorship/applications");
  const applications = await myMentorshipApplications(user.id);
  return (
    <div className="space-y-6">
      <PageHeader
        title="My mentorship applications"
        description="Track your applications. Accepted applicants are enrolled automatically; waitlisted applications are held in order."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mentorship", href: "/dashboard/mentorship" }, { label: "Applications" }]}
      />
      {applications.length === 0 ? (
        <EmptyState title="No applications yet" description="Browse open programs and apply — you can track every application here." />
      ) : (
        <ul className="space-y-2">
          {applications.map((application) => (
            <li key={application.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <Link href={`/dashboard/mentorship/${application.programSlug}`} className="font-medium hover:text-primary hover:underline">{application.programTitle}</Link>
                <span className="text-xs text-muted-foreground"> · applied {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(application.appliedAt)}</span>
                {application.reviewNote ? <p className="text-xs text-muted-foreground">Note: {application.reviewNote}</p> : null}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={application.status === "ACCEPTED" ? "default" : application.status === "REJECTED" ? "destructive" : "secondary"} className="font-normal">
                  {application.status.toLowerCase()}
                </Badge>
                {["APPLIED", "UNDER_REVIEW", "WAITLISTED"].includes(application.status) ? <WithdrawApplicationButton applicationId={application.id} /> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
