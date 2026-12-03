import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";

export const metadata = { title: "Appointments — Admin" };

export default async function AdminAppointmentsPage() {
  await requireMinimumRole("ADMIN", "/admin/mentorship/appointments");
  const appointments = await db.instructorAppointment.findMany({
    include: {
      mentor: { select: { email: true, name: true, profile: { select: { displayName: true } } } },
      student: { select: { email: true, name: true, profile: { select: { displayName: true } } } },
    },
    orderBy: { startsAt: "desc" },
    take: 100,
  });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Appointments"
        description="Booking ledger with statuses — admin view is read-only; mentors and students manage their own appointments."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Mentorship", href: "/admin/mentorship" }, { label: "Appointments" }]}
      />
      {appointments.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No appointments booked yet.</p>
      ) : (
        <ul className="space-y-2">
          {appointments.map((appointment) => (
            <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{appointment.topic}</span>
                <span className="text-xs text-muted-foreground">
                  {" "}· {appointment.student.profile?.displayName ?? appointment.student.name ?? appointment.student.email} with {appointment.mentor.profile?.displayName ?? appointment.mentor.name ?? appointment.mentor.email}
                </span>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <Badge variant={appointment.status === "CONFIRMED" || appointment.status === "COMPLETED" ? "default" : "outline"} className="font-normal">{appointment.status.toLowerCase()}</Badge>
                <p className="mt-1">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: appointment.timezone }).format(appointment.startsAt)} ({appointment.timezone})</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
