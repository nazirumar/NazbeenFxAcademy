import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { AttendanceManager } from "@/components/live/session-staff-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { canManageSession } from "@/modules/live/access";
import { attendanceReport } from "@/modules/live/attendance";
import { feedbackSummary } from "@/modules/live/feedback";

/** Attendance + feedback workspace. Registration does NOT imply attendance —
 * every record comes from a method (manual or check-in) and corrections are
 * audited. */
export default async function AttendancePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAuthenticatedUser("/instructor/live");
  const { id } = await params;
  const session = await db.liveSession.findUnique({ where: { id }, select: { id: true, title: true, createdById: true } });
  if (!session) notFound();
  if (!(await canManageSession(user, session))) notFound();

  const [report, summary] = await Promise.all([
    attendanceReport(user, id),
    feedbackSummary(user, id),
  ]);
  const rows = report.ok ? report.data.rows : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Attendance — ${session.title}`}
        description="Mark attended / partial / absent per participant. Corrections overwrite the record and are written to the audit trail."
        crumbs={[{ label: "Instructor", href: "/instructor/live" }, { label: session.title, href: `/instructor/live/${id}` }, { label: "Attendance" }]}
      />

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: "Registered (active)", value: rows.filter((row) => ["REGISTERED", "ATTENDED", "ABSENT", "WAITLISTED"].includes(row.registrationStatus)).length },
          { label: "Attended", value: rows.filter((row) => row.attendanceStatus === "ATTENDED").length },
          { label: "Partial", value: rows.filter((row) => row.attendanceStatus === "PARTIAL").length },
          { label: "No record", value: rows.filter((row) => row.attendanceStatus === null).length },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <p className="text-xl font-semibold tabular-nums">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {report.ok ? (
        <p className="text-sm">
          <a href={`/api/live/sessions/${id}/attendance-export`} className="text-primary underline-offset-4 hover:underline">Download attendance report (CSV)</a>
        </p>
      ) : null}

      <AttendanceManager
        sessionId={id}
        rows={rows.map((row) => ({
          userId: row.userId,
          name: row.name,
          email: row.email ?? "",
          status: row.registrationStatus,
          waitlistPosition: null,
          attendanceStatus: row.attendanceStatus,
        }))}
      />

      {summary.ok && summary.data.count > 0 ? (
        <section aria-label="Feedback summary" className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Feedback summary ({summary.data.count} submission(s))</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Overall {summary.data.averageOverall ?? "—"} · Clarity {summary.data.averageClarity ?? "—"} · Instructor {summary.data.averageInstructor ?? "—"} (1-5 scales, real submissions only)
          </p>
          {summary.data.suggestions.length > 0 ? (
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {summary.data.suggestions.slice(0, 10).map((item, index) => (
                <li key={index}>“{item.suggestion}”</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
