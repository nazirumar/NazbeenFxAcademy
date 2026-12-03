import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listOpenPrograms } from "@/modules/mentorship/programs";

export const metadata = { title: "Mentorship — Nazbeen Academy" };

export default async function MentorshipCatalogPage() {
  await requireAuthenticatedUser("/dashboard/mentorship");
  const programs = await listOpenPrograms();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Mentorship programs"
        description="Structured mentoring with academy mentors. Applications go through review; capacity is enforced fairly at enrollment."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mentorship" }]}
      />
      <nav className="flex flex-wrap gap-2 text-sm">
        <Link href="/dashboard/mentorship/applications" className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:text-primary hover:underline">My applications →</Link>
        <Link href="/dashboard/mentorship/my-programs" className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:text-primary hover:underline">My programs →</Link>
        <Link href="/dashboard/mentorship/sessions" className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:text-primary hover:underline">Sessions →</Link>
      </nav>
      {programs.length === 0 ? (
        <EmptyState title="No programs open right now" description="Published programs with open applications appear here. Check back soon." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {programs.map((program) => (
            <li key={program.id} className="flex flex-col rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{program.title}</span>
                {program.applicationOpen ? <Badge className="font-normal">Applications open</Badge> : <Badge variant="outline" className="font-normal">Closed</Badge>}
              </div>
              <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{program.description}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {program.type.toLowerCase().replaceAll("_", " ")} · {program.taken}/{program.maxParticipants ?? "∞"} enrolled
                {program.durationWeeks ? ` · ${program.durationWeeks} weeks` : ""}
              </p>
              {program.mentors.length > 0 ? <p className="mt-1 text-xs text-muted-foreground">Mentors: {program.mentors.map((mentor) => mentor.name).join(", ")}</p> : null}
              <Link href={`/dashboard/mentorship/${program.slug}`} className="mt-3 text-sm text-primary underline-offset-4 hover:underline">View details →</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
