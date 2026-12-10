import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { VerificationControls } from "@/components/instructors/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { listInstructorsForAdmin } from "@/modules/instructors/applications";

export const metadata = { title: "Instructors — Admin" };

export default async function AdminInstructorsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/instructors");
  const result = await listInstructorsForAdmin(admin);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructors"
        description="Profiles, verification and teaching load. Verification is granted only here — never inferred from application data."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Instructors" }]}
      />
      <nav className="flex flex-wrap gap-2 text-sm">
        <Link
          href="/admin/instructors/applications"
          className="bg-surface rounded-lg border border-border px-3 py-1.5 hover:text-primary hover:underline"
        >
          Applications →
        </Link>
        <Link
          href="/admin/instructors/assignments"
          className="bg-surface rounded-lg border border-border px-3 py-1.5 hover:text-primary hover:underline"
        >
          Assignments →
        </Link>
        <Link
          href="/admin/instructors/analytics"
          className="bg-surface rounded-lg border border-border px-3 py-1.5 hover:text-primary hover:underline"
        >
          Analytics →
        </Link>
        <Link
          href="/admin/instructors/earnings"
          className="bg-surface rounded-lg border border-border px-3 py-1.5 hover:text-primary hover:underline"
        >
          Earnings →
        </Link>
        <Link
          href="/admin/instructors/settings"
          className="bg-surface rounded-lg border border-border px-3 py-1.5 hover:text-primary hover:underline"
        >
          Settings →
        </Link>
        <Link
          href="/admin/mentorship"
          className="bg-surface rounded-lg border border-border px-3 py-1.5 hover:text-primary hover:underline"
        >
          Mentorship →
        </Link>
      </nav>
      {result.ok && result.data.length > 0 ? (
        <ul className="space-y-2">
          {result.data.map((instructor) => (
            <li key={instructor.id} className="bg-surface rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{instructor.displayName}</span>
                    {instructor.verified ? (
                      <Badge className="font-normal">Verified</Badge>
                    ) : (
                      <Badge variant="outline" className="font-normal">
                        Unverified
                      </Badge>
                    )}
                    <Badge variant="secondary" className="font-normal">
                      {instructor.status.toLowerCase()}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {instructor.email} · /dashboard/instructors/{instructor.slug} ·{" "}
                    {instructor.courseCount} course(s) · {instructor.studentCount} enrolled
                    student(s)
                  </p>
                </div>
                <VerificationControls profileId={instructor.id} verified={instructor.verified} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="bg-surface rounded-xl border border-border p-4 text-sm text-muted-foreground">
          No instructor profiles yet — approve an application to create the first one.
        </p>
      )}
    </div>
  );
}
