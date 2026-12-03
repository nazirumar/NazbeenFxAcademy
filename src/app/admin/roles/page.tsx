import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { ApprovalRequestControls } from "@/components/admin/admin-controls";
import { requireMinimumRole } from "@/lib/authorization";
import { listApprovalRequests } from "@/modules/admin/operations";
import { PERMISSIONS, ROLES } from "@/modules/auth/roles";
import { db } from "@/lib/db";

export const metadata = { title: "Roles & permissions — Admin" };

export default async function AdminRolesPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/roles");
  const requests = await listApprovalRequests(admin);
  const superAdminCount = await db.user.count({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
  const permissionEntries = Object.entries(PERMISSIONS);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & permissions"
        description={`${ROLES.length} roles in the hierarchy, ${permissionEntries.length} explicit permission keys. SUPER_ADMIN passes every check implicitly. Every role change is audited.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Roles" }]}
      />
      <section aria-label="Permission matrix" className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">Permission</th><th className="p-3">Allowed roles</th></tr>
          </thead>
          <tbody>
            {permissionEntries.map(([key, roles]) => (
              <tr key={key} className="border-t border-border">
                <td className="p-3 font-mono text-xs">{key}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {roles.map((role) => <Badge key={role} variant="secondary" className="font-normal">{role.toLowerCase()}</Badge>)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="rounded-xl border border-border bg-surface p-3 text-xs text-muted-foreground">
        Safety rules enforced in code: role changes require users:promote (SUPER_ADMIN only); an admin can never grant a permission
        they do not hold; the last active SUPER_ADMIN cannot be demoted, suspended or banned ({superAdminCount} active now);
        granting SUPER_ADMIN requires a two-person approval request; self-approval is denied and audited.
      </p>
      <section aria-label="Approval requests" className="space-y-3">
        <h2 className="text-lg font-semibold">Approval requests</h2>
        {requests.ok && requests.data.length > 0 ? (
          <ul className="space-y-2">
            {requests.data.map((request) => (
              <li key={request.id} className="rounded-xl border border-border bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium">{request.kind.replaceAll("_", " ").toLowerCase()}</span>
                    <span className="text-xs text-muted-foreground"> · by {request.requesterEmail} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(request.createdAt)}</span>
                    <p className="mt-0.5 text-xs text-muted-foreground">{request.reason}</p>
                  </div>
                  <Badge variant={request.status === "APPROVED" ? "default" : request.status === "REJECTED" ? "destructive" : "secondary"} className="font-normal">{request.status.toLowerCase()}</Badge>
                </div>
                {request.status === "PENDING" ? <div className="mt-2"><ApprovalRequestControls requestId={request.id} requesterEmail={request.requesterEmail} viewerEmail={admin.email} /></div> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted-foreground">No approval requests.</p>
        )}
      </section>
    </div>
  );
}
