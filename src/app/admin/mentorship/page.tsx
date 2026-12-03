import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

export const metadata = { title: "Mentorship — Admin" };

export default async function AdminMentorshipPage() {
  await requireMinimumRole("ADMIN", "/admin/mentorship");
  const [programs, applications, appointments, agreements] = await Promise.all([
    db.mentorshipProgram.count(),
    db.mentorshipApplication.count(),
    db.instructorAppointment.count(),
    db.instructorCompensationAgreement.count(),
  ]);
  const sections = [
    { href: "/admin/mentorship/programs", label: "Programs", description: `${programs} program(s) — create, assign mentors, open/close applications, archive.` },
    { href: "/admin/mentorship/applications", label: "Applications", description: `${applications} application(s) — review, accept (transactional capacity), waitlist, reject.` },
    { href: "/admin/mentorship/appointments", label: "Appointments", description: `${appointments} appointment(s) — booking ledger with statuses and audits.` },
    { href: "/admin/mentorship/agreements", label: "Compensation", description: `${agreements} agreement(s) — financial-admin only, verified-payment records, no payouts.` },
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Mentorship management"
        description="Programs, applications, appointments and compensation foundations."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Mentorship" }]}
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {sections.map((section) => (
          <li key={section.href} className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold"><Link href={section.href} className="hover:text-primary hover:underline">{section.label}</Link></h2>
            <p className="mt-1 text-sm text-muted-foreground">{section.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
