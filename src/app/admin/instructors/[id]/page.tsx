import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

interface ApplicationDetailPageProps {
  params: Promise<{ id: string }>;
}

/** Application detail for reviewers — shows everything the applicant submitted. */
export default async function ApplicationDetailPage({ params }: ApplicationDetailPageProps) {
  const { id } = await params;
  const application = await db.instructorApplication.findUnique({
    where: { id },
    include: { user: { select: { email: true, name: true } }, decidedBy: { select: { name: true, email: true } } },
  });
  if (!application) {
    return <div className="p-8 text-sm text-muted-foreground">Application not found.</div>;
  }
  const fields: [string, string][] = [
    ["Full name", application.fullName],
    ["Display name", application.displayName],
    ["Forex teaching experience", application.forexExperience],
    ["Areas of expertise", application.expertise],
    ["Educational qualifications", application.qualifications],
    ["Certifications", application.certifications ?? "—"],
    ["Teaching years", application.teachingYears !== null ? String(application.teachingYears) : "—"],
    ["Portfolio", application.portfolioUrl ?? "—"],
    ["Website", application.websiteUrl ?? "—"],
    ["Sample material", application.sampleUrl ?? "—"],
    ["Availability", application.availability ?? "—"],
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        title={`Application — ${application.displayName}`}
        description={`${application.fullName} · ${application.user.email}`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Applications", href: "/admin/instructors/applications" }, { label: application.displayName }]}
      />
      <Badge variant="secondary" className="font-normal">{application.status.toLowerCase().replaceAll("_", " ")}</Badge>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Professional biography</h2>
        <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{application.biography}</p>
      </section>
      <dl className="grid gap-2 sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-border bg-surface p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 break-words text-sm">{value}</dd>
          </div>
        ))}
      </dl>
      {application.decidedBy ? (
        <p className="text-xs text-muted-foreground">
          Decided by {application.decidedBy.name ?? application.decidedBy.email} on {application.decidedAt ? new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(application.decidedAt) : "—"}
        </p>
      ) : null}
    </div>
  );
}
