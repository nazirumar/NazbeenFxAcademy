import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { ProgramStatusControls, ProgramMentorControls } from "@/components/instructors/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { listProgramsForAdmin } from "@/modules/mentorship/programs";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";

export const metadata = { title: "Mentorship programs — Admin" };

export default async function AdminProgramsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/mentorship/programs");
  const [result, mentors] = await Promise.all([
    listProgramsForAdmin(admin),
    db.user.findMany({ where: { role: { in: ["MENTOR", "INSTRUCTOR", "MODERATOR", "ADMIN"] } }, select: { id: true, email: true, name: true, profile: { select: { displayName: true } } }, orderBy: { email: "asc" }, take: 100 }),
  ]);
  const mentorOptions = mentors.map((mentor) => ({ id: mentor.id, label: mentor.profile?.displayName ?? mentor.name ?? mentor.email }));
  return (
    <div className="space-y-6">
      <PageHeader
        title="Mentorship programs"
        description="Structured programs with capacity, deadlines and mentor assignment. Accepted applicants become enrolled participants transactionally."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Mentorship", href: "/admin/mentorship" }, { label: "Programs" }]}
      />
      <section aria-label="Create program" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Create program</h2>
        <form
          className="grid gap-3 sm:grid-cols-2"
          action={async (formData: FormData) => {
            "use server";
            const { saveProgramAction } = await import("@/modules/mentorship/admin-actions");
            const admin_ = await requireMinimumRole("ADMIN", "/admin/mentorship/programs");
            const result = await saveProgramAction(formData);
            if (!result.ok) throw new Error(result.error.message);
            revalidatePath("/admin/mentorship/programs");
            void admin_;
          }}
        >
          <div className="space-y-1"><Label htmlFor="p-title">Title</Label><Input id="p-title" name="title" required /></div>
          <div className="space-y-1"><Label htmlFor="p-type">Type</Label>
            <select id="p-type" name="type" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              {["INDIVIDUAL", "GROUP", "COURSE_BASED", "SHORT_TERM", "STRUCTURED_LEARNING", "STRATEGY_DEVELOPMENT"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ").toLowerCase()}</option>)}
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="p-description">Description</Label><textarea id="p-description" name="description" required rows={3} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="p-objectives">Learning objectives</Label><textarea id="p-objectives" name="objectives" required rows={2} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" /></div>
          <div className="space-y-1"><Label htmlFor="p-capacity">Max participants</Label><Input id="p-capacity" name="maxParticipants" type="number" min={1} max={500} /></div>
          <div className="space-y-1"><Label htmlFor="p-duration">Duration (weeks)</Label><Input id="p-duration" name="durationWeeks" type="number" min={1} max={104} /></div>
          <div className="space-y-1"><Label htmlFor="p-deadline">Application deadline</Label><Input id="p-deadline" name="applicationDeadline" type="date" /></div>
          <div className="space-y-1"><Label htmlFor="p-start">Starts</Label><Input id="p-start" name="startsAt" type="date" /></div>
          <div className="space-y-1"><Label htmlFor="p-schedule">Schedule note</Label><Input id="p-schedule" name="scheduleNote" /></div>
          <div className="space-y-1"><Label htmlFor="p-plan">Membership plan slug (optional)</Label><Input id="p-plan" name="membershipPlanSlug" className="font-mono" /></div>
          <div className="sm:col-span-2"><Button type="submit" size="sm">Create program</Button></div>
        </form>
      </section>
      {result.ok && result.data.length > 0 ? (
        <ul className="space-y-3">
          {result.data.map((program) => (
            <li key={program.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{program.title}</span>
                    <Badge variant="secondary" className="font-normal">{program.type.toLowerCase().replaceAll("_", " ")}</Badge>
                    <Badge variant={["APPLICATION_OPEN", "ACTIVE", "PUBLISHED"].includes(program.status) ? "default" : "outline"} className="font-normal">{program.status.toLowerCase().replaceAll("_", " ")}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{program.activeEnrollments}/{program.capacity ?? "∞"} enrolled · {program.applications} application(s)</p>
                </div>
                <ProgramStatusControls programId={program.id} status={program.status} />
              </div>
              <div className="mt-3 border-t border-border pt-3">
                <ProgramMentorControls programId={program.id} mentors={mentorOptions} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No programs yet — create the first one above.</p>
      )}
    </div>
  );
}
