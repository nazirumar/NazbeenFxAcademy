import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { AppointmentControls } from "@/components/instructors/admin-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listAppointmentsForStudent } from "@/modules/mentorship/appointments";

export const metadata = { title: "My sessions — Nazbeen Academy" };

export default async function MySessionsPage() {
  const user = await requireAuthenticatedUser("/dashboard/mentorship/sessions");
  const appointments = await listAppointmentsForStudent(user.id);
  return (
    <div className="space-y-6">
      <PageHeader
        title="My sessions"
        description={`Requested and confirmed appointments. Cancellations close 12 hours before the session. All times shown in the session's timezone.`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mentorship", href: "/dashboard/mentorship" }, { label: "Sessions" }]}
      />
      {appointments.length === 0 ? (
        <EmptyState title="No sessions yet" description="Book a session from your mentor's availability on a program page." />
      ) : (
        <ul className="space-y-2">
          {appointments.map((appointment) => (
            <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{appointment.topic}</span>
                <p className="text-xs text-muted-foreground">
                  with {appointment.mentorName} · {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(appointment.startsAt)} UTC
                  {appointment.cancellationReason ? ` · cancelled: ${appointment.cancellationReason}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={appointment.status === "CONFIRMED" || appointment.status === "COMPLETED" ? "default" : appointment.status === "CANCELLED" ? "destructive" : "secondary"} className="font-normal">
                  {appointment.status.toLowerCase()}
                </Badge>
                <AppointmentControls appointmentId={appointment.id} status={appointment.status} role="student" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
