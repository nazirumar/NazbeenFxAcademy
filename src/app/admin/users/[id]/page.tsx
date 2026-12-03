import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { AdminRoleForm, AdminStatusForm } from "@/components/admin/student-manage-forms";
import { AdminNoteForm } from "@/components/admin/admin-controls";
import { ActivityTimeline } from "@/components/dashboard/activity-timeline";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/authorization";
import { hasPermission, ROLE_LABELS } from "@/modules/auth/roles";
import { getStudentDetail } from "@/modules/admin/service";
import { listAdminNotes } from "@/modules/admin/operations";

interface UserDetailPageProps {
  params: Promise<{ id: string }>;
}

export const metadata = { title: "User detail — Nazbeen Academy Admin" };

export default async function AdminUserDetailPage({ params }: UserDetailPageProps) {
  const viewer = await getCurrentUser();
  if (!viewer) notFound();
  const { id } = await params;
  const detail = await getStudentDetail(id);
  if (!detail) notFound();
  const notes = await listAdminNotes(viewer, id);

  return (
    <div className="space-y-6">
      <PageHeader
        title={detail.email}
        description={`${ROLE_LABELS[detail.role]} · ${detail.status.toLowerCase()}`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Users", href: "/admin/users" }, { label: detail.email }]}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="p-4"><p className="text-lg font-semibold tabular-nums">{detail.enrollments.length}</p><p className="text-xs text-muted-foreground">Enrollments</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-lg font-semibold tabular-nums">{detail.enrollments.filter((row) => row.status === "COMPLETED").length}</p><p className="text-xs text-muted-foreground">Completed courses</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-lg font-semibold">{Math.round(detail.studySecondsTotal / 60)} min</p><p className="text-xs text-muted-foreground">Total study time</p></CardContent></Card>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary" className="font-normal">Role: {ROLE_LABELS[detail.role]}</Badge>
        <Badge variant="outline" className="font-normal">Status: {detail.status.toLowerCase()}</Badge>
        {detail.emailVerified ? <Badge variant="outline" className="font-normal">Email verified</Badge> : null}
      </div>
      {hasPermission(viewer, "students:manage") ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Account management</h2>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <AdminStatusForm targetId={id} currentStatus={detail.status} canManage={hasPermission(viewer, "students:manage")} />
            {hasPermission(viewer, "users:promote") ? <AdminRoleForm targetId={id} currentRole={detail.role} canPromote={hasPermission(viewer, "users:promote")} /> : (
              <p className="text-xs text-muted-foreground">Role changes require users:promote (SUPER_ADMIN). Granting SUPER_ADMIN additionally requires a two-person approval on the roles page.</p>
            )}
          </div>
        </section>
      ) : null}
      {hasPermission(viewer, "platform:access") ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Internal administrative notes</h2>
          <div className="mt-2"><AdminNoteForm userId={id} /></div>
          {notes.ok && notes.data.length > 0 ? (
            <ul className="mt-3 space-y-1.5 text-sm">
              {notes.data.map((note) => (
                <li key={note.id} className="rounded-lg border border-border bg-secondary/40 p-2.5">
                  <p>{note.note}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{note.actorEmail ?? "system"} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(note.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Learning activity</h2>
        <div className="mt-2"><ActivityTimeline items={detail.recentActivity.map((row) => ({ id: row.id, activityType: row.activityType, description: row.description, createdAt: row.createdAt }))} /></div>
      </section>
    </div>
  );
}
