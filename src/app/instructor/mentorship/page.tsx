import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { CreateNoteForm, CreateMentorAssignmentForm, MentorAssignmentRowControls, AppointmentControls } from "@/components/instructors/admin-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { listProgramParticipants } from "@/modules/mentorship/workspace";
import { listAssignmentsForMentor } from "@/modules/mentorship/workspace";
import { listAppointmentsForMentor } from "@/modules/mentorship/appointments";
import { getAvailability, listBookableSlots } from "@/modules/mentorship/appointments";

export const metadata = { title: "Mentorship — Instructor" };

export default async function InstructorMentorshipPage() {
  const user = await requireAuthenticatedUser("/instructor/mentorship");
  const programAssignments = await db.mentorshipProgramMentor.findMany({
    where: { mentorId: user.id },
    include: { program: { select: { id: true, title: true, status: true } } },
    take: 10,
  });
  const participants = await Promise.all(programAssignments.map(async (assignment) => ({
    program: assignment.program,
    rows: await listProgramParticipants(user, assignment.program.id).then((result) => result.ok ? result.data : []),
  })));
  const assignments = await listAssignmentsForMentor(user);
  const appointments = await listAppointmentsForMentor(user.id);
  const availability = await getAvailability(user.id);
  const slots = await listBookableSlots(user.id, 7);
  void slots;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Mentorship workspace"
        description="Assigned programs, participants, educational notes (with explicit visibility) and appointments."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Mentorship" }]}
      />

      {programAssignments.length === 0 ? (
        <EmptyState title="No programs assigned" description="When an administrator assigns you to a mentorship program, its participants and tools appear here." />
      ) : (
        participants.map(({ program, rows }) => (
          <section key={program.id} aria-label={`Program: ${program.title}`} className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{program.title}</h2>
              <Badge variant="secondary" className="font-normal">{program.status.toLowerCase().replaceAll("_", " ")}</Badge>
            </div>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No enrolled participants yet.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {rows.map((row) => (
                  <li key={row.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-secondary/40 px-3 py-2">
                    <span>{row.displayName}<span className="text-xs text-muted-foreground"> · {row.status.toLowerCase()} · {row.assignmentsOpen} open assignment(s) · {row.appointmentsCount} session(s)</span></span>
                  </li>
                ))}
              </ul>
            )}
            <details className="border-t border-border pt-3">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Tools: notes & assignments</summary>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <CreateNoteForm programId={program.id} students={rows.map((row) => ({ id: row.userId, label: row.displayName }))} />
                <CreateMentorAssignmentForm programId={program.id} students={rows.map((row) => ({ id: row.userId, label: row.displayName }))} />
              </div>
            </details>
          </section>
        ))
      )}

      <section aria-label="My assignments" className="space-y-3">
        <h2 className="text-lg font-semibold">Assignments I created</h2>
        {assignments.ok && assignments.data.length > 0 ? (
          <ul className="space-y-2">
            {assignments.data.map((assignment) => (
              <li key={assignment.id} className="rounded-xl border border-border bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{assignment.title}</span>
                  <Badge variant={assignment.status === "SUBMITTED" ? "default" : "secondary"} className="font-normal">{assignment.status.toLowerCase()}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{assignment.studentName}{assignment.dueDate ? ` · due ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(assignment.dueDate)}` : ""}</p>
                {assignment.submissionNote ? <p className="mt-1 text-xs">Submission: {assignment.submissionNote}</p> : null}
                <div className="mt-2"><MentorAssignmentRowControls assignmentId={assignment.id} status={assignment.status} isMentor={true} /></div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No assignments yet — create one from a program above.</p>
        )}
      </section>

      <section aria-label="Appointments" className="space-y-3">
        <h2 className="text-lg font-semibold">Appointments</h2>
        <p className="text-xs text-muted-foreground">Availability: {availability.rules.length} weekly rule(s), timezone {availability.timezone}. Configure at <a href="/instructor/availability" className="text-primary underline">availability</a>.</p>
        {appointments.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No appointments booked.</p>
        ) : (
          <ul className="space-y-2">
            {appointments.map((appointment) => (
              <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
                <div>
                  <span className="font-medium">{appointment.topic}</span>
                  <p className="text-xs text-muted-foreground">
                    {appointment.studentName} · {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(appointment.startsAt)} UTC
                    {appointment.studentNote ? ` · note: ${appointment.studentNote}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={appointment.status === "CONFIRMED" || appointment.status === "COMPLETED" ? "default" : "secondary"} className="font-normal">{appointment.status.toLowerCase()}</Badge>
                  <AppointmentControls appointmentId={appointment.id} status={appointment.status} role="mentor" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
