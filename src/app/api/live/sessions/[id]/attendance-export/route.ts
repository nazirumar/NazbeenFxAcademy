import { requireApiUser } from "@/lib/api";
import { attendanceReport } from "@/modules/live/attendance";

/** GET — CSV attendance report (manager-only; same data as the UI). */
export async function GET(_request: Request, props: RouteContext<"/api/live/sessions/[id]/attendance-export">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const report = await attendanceReport(user, id);
  if (!report.ok) {
    return new Response(report.message, { status: report.code === "NOT_FOUND" ? 404 : 403 });
  }
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const lines = [
    "session,starts_at,timezone,member_email,member_name,registration_status,attendance_status,method,join_at",
    ...report.data.rows.map((row) => [
      escape(report.data.session.title),
      report.data.session.startsAt.toISOString(),
      report.data.session.timezone,
      escape(row.email ?? ""),
      escape(row.name ?? ""),
      row.registrationStatus,
      row.attendanceStatus ?? "",
      row.method ?? "",
      row.joinAt?.toISOString() ?? "",
    ].join(",")),
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendance-${id}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
