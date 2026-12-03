import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { ApplyToProgramButton } from "@/components/instructors/admin-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getProgramBySlug } from "@/modules/mentorship/programs";

interface ProgramDetailPageProps {
  params: Promise<{ slug: string }>;
}

export default async function ProgramDetailPage({ params }: ProgramDetailPageProps) {
  const user = await requireAuthenticatedUser("/dashboard/mentorship");
  const { slug } = await params;
  const result = await getProgramBySlug(slug);
  if (!result.ok) {
    return <div className="p-8 text-sm text-muted-foreground">This program is not available.</div>;
  }
  const program = result.data;
  const money = program.priceReferenceMinor !== null ? `${(program.priceReferenceMinor / 100).toFixed(2)} ${program.currency}` : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title={program.title}
        description={program.type.toLowerCase().replaceAll("_", " ")}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mentorship", href: "/dashboard/mentorship" }, { label: program.title }]}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={program.applicationOpen ? "default" : "outline"} className="font-normal">{program.applicationOpen ? "Applications open" : program.status.toLowerCase().replaceAll("_", " ")}</Badge>
        <Badge variant="secondary" className="font-normal">{program.taken}/{program.maxParticipants ?? "∞"} enrolled</Badge>
        {program.durationWeeks ? <Badge variant="secondary" className="font-normal">{program.durationWeeks} weeks</Badge> : null}
        {money ? <Badge variant="outline" className="font-normal">Price reference: {money}</Badge> : null}
        {program.membershipPlanSlug ? <Badge variant="outline" className="font-normal">Membership: {program.membershipPlanSlug}</Badge> : null}
      </div>
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold">About this program</h2>
        <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{program.description}</p>
      </section>
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold">Learning objectives</h2>
        <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{program.objectives}</p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Mentors</h2>
          <p className="mt-1 text-sm text-muted-foreground">{program.mentors.map((mentor) => `${mentor.name}${mentor.isLead ? " (lead)" : ""}`).join(", ") || "To be assigned"}</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Schedule</h2>
          <p className="mt-1 text-sm text-muted-foreground">{program.scheduleNote ?? "To be announced"}</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Eligibility</h2>
          <p className="mt-1 text-sm text-muted-foreground">{program.eligibilityNote ?? "Open to all students"}</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Deadline</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {program.deadline ? new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(program.deadline) : "No deadline"}
            {program.startsAt ? ` · starts ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(program.startsAt)}` : ""}
          </p>
        </section>
      </div>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold">Apply</h2>
        <ApplyToProgramButton programId={program.id} open={program.applicationOpen} />
      </section>
    </div>
  );
}
