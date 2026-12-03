import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { AdminRoleForm, AdminStatusForm } from "@/components/admin/student-manage-forms";
import { ActivityTimeline } from "@/components/dashboard/activity-timeline";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/authorization";
import { hasPermission, ROLE_LABELS } from "@/modules/auth/roles";
import { getStudentDetail } from "@/modules/admin/service";

export const metadata = { title: "Student detail — Nazbeen Academy Admin" };

function statusBadgeClass(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "bg-success/15 text-success ring-1 ring-success/30";
    case "PENDING":
      return "bg-warning/15 text-warning ring-1 ring-warning/30";
    case "SUSPENDED":
    case "BANNED":
      return "bg-destructive/15 text-destructive ring-1 ring-destructive/30";
    default:
      return "";
  }
}

/**
 * Student management detail — profile, enrollment summary, learning activity,
 * and the status/role management forms. The viewer's permissions decide which
 * forms render; every submitted change is re-verified server-side and audited.
 */
export default async function AdminStudentDetailPage(
  props: PageProps<"/admin/students/[id]">,
) {
  const viewer = await getCurrentUser();
  const { id } = await props.params;

  const detail = await getStudentDetail(id);
  if (!detail) notFound();

  const canManage = viewer ? hasPermission(viewer, "students:manage") : false;
  const canPromote = viewer ? hasPermission(viewer, "users:promote") : false;
  const timeFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
  const studyHours = Math.round(detail.studySecondsTotal / 360) / 10;

  return (
    <div className="space-y-6">
      <PageHeader
        title={detail.name ?? detail.email}
        description={`Account detail and management. Created ${timeFormatter.format(detail.createdAt)}.`}
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Students", href: "/admin/students" },
          { label: detail.name ?? detail.email },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Account</h2>
            <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[9rem_1fr]">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="text-foreground">{detail.email}</dd>
              <dt className="text-muted-foreground">Role</dt>
              <dd>
                <Badge variant="secondary">{ROLE_LABELS[detail.role]}</Badge>
              </dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                <Badge variant="secondary" className={statusBadgeClass(detail.status)}>
                  {detail.status}
                </Badge>
              </dd>
              <dt className="text-muted-foreground">Email verified</dt>
              <dd className="text-foreground">{detail.emailVerified ? "yes" : "no"}</dd>
              <dt className="text-muted-foreground">Display name</dt>
              <dd className="text-foreground">{detail.profile?.displayName ?? "—"}</dd>
              <dt className="text-muted-foreground">Timezone</dt>
              <dd className="text-foreground">{detail.profile?.timezone ?? "—"}</dd>
              <dt className="text-muted-foreground">Country</dt>
              <dd className="text-foreground">{detail.profile?.country ?? "—"}</dd>
              <dt className="text-muted-foreground">Bio</dt>
              <dd className="text-foreground">{detail.profile?.bio ?? "—"}</dd>
              <dt className="text-muted-foreground">Preferences</dt>
              <dd className="text-foreground">
                {detail.preferences
                  ? `${detail.preferences.theme} · daily goal ${detail.preferences.dailyStudyGoalMinutes} min`
                  : "not set"}
              </dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Learning summary</h2>
            <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[9rem_1fr]">
              <dt className="text-muted-foreground">Enrollments</dt>
              <dd className="text-foreground">
                {detail.enrollments.length === 0
                  ? "none"
                  : detail.enrollments
                      .map((e) => `${e.courseId} (${e.status}, ${e.progress}%)`)
                      .join(", ")}
              </dd>
              <dt className="text-muted-foreground">Goals (recent)</dt>
              <dd className="text-foreground">
                {detail.goals.length === 0
                  ? "none"
                  : detail.goals.map((g) => `${g.title} (${g.status})`).join(", ")}
              </dd>
              <dt className="text-muted-foreground">Tracked study time</dt>
              <dd className="text-foreground">{studyHours > 0 ? `${studyHours} h` : "0 min"}</dd>
              <dt className="text-muted-foreground">Notifications</dt>
              <dd className="text-foreground">{detail.notificationsCount} total</dd>
            </dl>
            <div className="mt-5 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-foreground">Recent activity</h3>
              <div className="mt-3">
                <ActivityTimeline items={detail.recentActivity} />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Account status</h2>
            <div className="mt-3">
              <AdminStatusForm targetId={detail.id} currentStatus={detail.status} canManage={canManage} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold text-foreground">Role management</h2>
            <div className="mt-3">
              <AdminRoleForm targetId={detail.id} currentRole={detail.role} canPromote={canPromote} />
            </div>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        Every change on this page is double-checked server-side (permission, rank-over-target, not
        self, last-Super-Admin lockout) and written to the{" "}
        <Link href="/admin/audit-logs" className="font-medium text-primary underline-offset-4 hover:underline">
          audit log
        </Link>
        .
      </p>
    </div>
  );
}
