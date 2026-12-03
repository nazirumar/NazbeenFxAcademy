import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { AttendanceManager } from "@/components/live/session-staff-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { canManageSession } from "@/modules/live/access";

/** Attendee list (registrations + waitlist) for one managed session. */
export default async function AttendeesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAuthenticatedUser("/instructor/live");
  const { id } = await params;
  const session = await db.liveSession.findUnique({ where: { id }, select: { id: true, title: true, createdById: true } });
  if (!session) notFound();
  if (!(await canManageSession(user, session))) notFound();

  const rows = await db.liveSessionRegistration.findMany({
    where: { sessionId: id, status: { not: "CANCELLED" } },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: [{ status: "asc" }, { registeredAt: "asc" }],
    take: 500,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Attendees — ${session.title}`}
        description="Registrations and waitlist. Promoting the waitlist is transactional and audited."
        crumbs={[{ label: "Instructor", href: "/instructor/live" }, { label: session.title, href: `/instructor/live/${id}` }, { label: "Attendees" }]}
      />
      <AttendanceManager
        sessionId={id}
        rows={rows.map((row) => ({
          userId: row.userId,
          name: row.user.name,
          email: row.user.email,
          status: row.status,
          waitlistPosition: row.waitlistPosition,
          attendanceStatus: null,
        }))}
      />
      <div className="flex gap-4 text-sm">
        <Link href={`/instructor/live/${id}/attendance`} className="text-primary underline-offset-4 hover:underline">Attendance record →</Link>
        <Link href={`/instructor/live/${id}`} className="text-primary underline-offset-4 hover:underline">Back to session →</Link>
      </div>
    </div>
  );
}
