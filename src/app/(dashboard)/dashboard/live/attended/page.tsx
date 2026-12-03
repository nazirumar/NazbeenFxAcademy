import Link from "next/link";
import { UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listMyAttendance } from "@/modules/live/attendance";

const METHOD_LABELS: Record<string, string> = {
  MANUAL_INSTRUCTOR: "Recorded by instructor",
  MANUAL_ADMIN: "Recorded by admin",
  CHECKIN_CODE: "Check-in code",
  PROVIDER_IMPORT: "Provider data",
};

/** Attendance history — real records only; registration never implies attendance. */
export default async function AttendedPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireAuthenticatedUser("/dashboard/live/attended");
  const query = await searchParams;
  const page = Number(query.page ?? "1") || 1;
  const records = await listMyAttendance(user.id, page);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attended sessions"
        description="Your attendance history as recorded by instructors, admins, or your own check-in codes."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "Attended" }]}
      />
      {records.total === 0 ? (
        <EmptyState icon={UserCheck} title="No attendance records yet" description="When you attend a live session (or check in with a code), the record appears here." />
      ) : (
        <ul className="space-y-2">
          {records.items.map((record) => (
            <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-4 text-sm">
              <div>
                <Link href={`/dashboard/live/${record.session.slug}`} className="font-medium hover:text-primary hover:underline">{record.session.title}</Link>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat("en", { timeZone: record.session.timezone, dateStyle: "medium", timeStyle: "short" }).format(record.session.startsAt)} · {METHOD_LABELS[record.method] ?? record.method}
                  {record.joinAt ? ` · checked in ${new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(record.joinAt)}` : ""}
                </p>
              </div>
              <Badge variant={record.status === "ATTENDED" ? "default" : record.status === "PARTIAL" ? "secondary" : "outline"} className="font-normal">
                {record.status === "ATTENDED" ? "Attended" : record.status === "PARTIAL" ? "Partially attended" : "Absent"}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
