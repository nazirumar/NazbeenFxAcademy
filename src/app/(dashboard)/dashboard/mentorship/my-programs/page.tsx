import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { MentorAssignmentRowControls } from "@/components/instructors/admin-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { myEnrollments } from "@/modules/mentorship/programs";
import { listAssignmentsForStudent } from "@/modules/mentorship/workspace";
import { listNotesForViewer } from "@/modules/mentorship/workspace";

export const metadata = { title: "My programs — Nazbeen Academy" };

export default async function MyProgramsPage() {
  const user = await requireAuthenticatedUser("/dashboard/mentorship/my-programs");
  const [enrollments, assignments] = await Promise.all([
    myEnrollments(user.id),
    listAssignmentsForStudent(user.id),
  ]);
  const notes = await Promise.all(enrollments.map(async (enrollment) => ({
    programId: enrollment.programId,
    title: enrollment.programTitle,
    notes: await listNotesForViewer(user, enrollment.programId, user.id).then((result) => result.ok ? result.data : []),
  })));

  return (
    <div className="space-y-8">
      <PageHeader
        title="My mentorship programs"
        description="Your enrollments, mentor notes shared with you, and educational assignments."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mentorship", href: "/dashboard/mentorship" }, { label: "My programs" }]}
      />
      {enrollments.length === 0 ? (
        <EmptyState title="Not enrolled in a program yet" description="Accepted applications appear here with your mentor's notes and assignments." />
      ) : (
        <section aria-label="Enrollments" className="space-y-3">
          {enrollments.map((enrollment) => (
            <div key={enrollment.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/dashboard/mentorship/${enrollment.programSlug}`} className="font-semibold hover:text-primary hover:underline">{enrollment.programTitle}</Link>
                  <p className="text-xs text-muted-foreground">
                    {enrollment.status.toLowerCase()} · enrolled {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(enrollment.enrolledAt)}
                    {enrollment.mentorName ? ` · mentor ${enrollment.mentorName}` : ""}
                    {enrollment.scheduleNote ? ` · ${enrollment.scheduleNote}` : ""}
                  </p>
                </div>
                <Badge variant={enrollment.status === "ACTIVE" ? "default" : "outline"} className="font-normal">{enrollment.programStatus.toLowerCase()}</Badge>
              </div>
              {notes.find((row) => row.programId === enrollment.programId)?.notes.length ? (
                <div className="mt-3 border-t border-border pt-3">
                  <h3 className="text-xs font-semibold text-muted-foreground">Mentor notes shared with you</h3>
                  <ul className="mt-1.5 space-y-1.5">
                    {notes.find((row) => row.programId === enrollment.programId)!.notes.map((note) => (
                      <li key={note.id} className="rounded-lg border border-border bg-secondary/40 p-2.5 text-sm">
                        <p className="font-medium">{note.title}</p>
                        <p className="text-muted-foreground">{note.body}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{note.authorName}{note.editedAt ? " (edited)" : ""}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ))}
        </section>
      )}
      <section aria-label="Assignments" className="space-y-3">
        <h2 className="text-lg font-semibold">Assignments</h2>
        {assignments.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No assignments from your mentor yet.</p>
        ) : (
          <ul className="space-y-2">
            {assignments.map((assignment) => (
              <li key={assignment.id} className="rounded-xl border border-border bg-surface p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{assignment.title}</span>
                  <Badge variant={assignment.status === "COMPLETED" || assignment.status === "REVIEWED" ? "default" : "secondary"} className="font-normal">{assignment.status.toLowerCase()}</Badge>
                </div>
                <p className="mt-1 text-muted-foreground">{assignment.instructions}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {assignment.mentorName}
                  {assignment.dueDate ? ` · due ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(assignment.dueDate)}` : ""}
                  {assignment.programTitle ? ` · ${assignment.programTitle}` : ""}
                </p>
                {assignment.submissionNote ? <p className="mt-1 text-xs text-muted-foreground">Submitted: {assignment.submissionNote}</p> : null}
                {assignment.feedback ? <p className="mt-1 rounded-lg border border-primary/40 bg-primary/5 p-2 text-xs">Mentor feedback: {assignment.feedback}</p> : null}
                <div className="mt-2"><MentorAssignmentRowControls assignmentId={assignment.id} status={assignment.status} isMentor={false} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
