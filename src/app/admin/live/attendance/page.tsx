import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

const METHOD_LABELS: Record<string, string> = {
  MANUAL_INSTRUCTOR: "Instructor",
  MANUAL_ADMIN: "Admin",
  CHECKIN_CODE: "Check-in code",
  PROVIDER_IMPORT: "Provider import",
};

/** Admin: attendance records with methods — corrections are audited. */
export default async function AdminAttendancePage() {
  const records = await db.liveSessionAttendance.findMany({
    include: {
      user: { select: { name: true, email: true } },
      session: { select: { slug: true, title: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        description="Every attendance record with its method. Manual entries and corrections are audited per session."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Live Learning", href: "/admin/live" }, { label: "Attendance" }]}
      />
      {records.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No attendance records yet — they appear once sessions are run.</p>
      ) : (
        <ul className="space-y-2">
          {records.map((record) => (
            <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{record.user.name ?? record.user.email}</span>
                <span className="ml-2 text-xs text-muted-foreground">
                  <Link href={`/dashboard/live/${record.session.slug}`} className="hover:underline">{record.session.title}</Link>
                </span>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {METHOD_LABELS[record.method] ?? record.method}
                  {record.joinAt ? ` · joined ${new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(record.joinAt)}` : ""}
                </p>
              </div>
              <Badge variant={record.status === "ATTENDED" ? "default" : record.status === "PARTIAL" ? "secondary" : "outline"} className="font-normal">
                {record.status}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
