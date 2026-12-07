import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { db } from "@/lib/db";

export const metadata = { title: "Subscription operations — Admin" };

export default async function AdminSubscriptionOperationsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/subscriptions/operations");
  if (!hasPermission(admin, "payments:operations")) {
    return <div className="p-8 text-sm text-muted-foreground">payments:operations permission required.</div>;
  }
  const [statusGroups, rows, totals] = await Promise.all([
    db.subscription.groupBy({ by: ["status"], _count: { id: true } }),
    db.subscription.findMany({
      include: { user: { select: { email: true } }, plan: { select: { name: true, slug: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.subscription.aggregate({ where: { status: "ACTIVE" }, _sum: { amountMinor: true } }),
  ]);
  const count = (status: string) => statusGroups.find((row) => row.status === status)?._count.id ?? 0;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription operations"
        description="Subscription records from verified payments. Entitlements derive from verified payments only — this view never modifies subscription state."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Subscriptions", href: "/admin/subscriptions" }, { label: "Operations" }]}
      />
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {["ACTIVE", "PENDING", "PAST_DUE", "CANCELLED", "EXPIRED", "SUSPENDED"].map((status) => (
          <div key={status} className="rounded-xl border border-border bg-surface p-3 text-sm">
            <p className="text-lg font-semibold tabular-nums">{count(status)}</p>
            <p className="text-xs text-muted-foreground">{status.toLowerCase().replaceAll("_", " ")}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Monthly recurring value across ACTIVE subscriptions: {((totals._sum.amountMinor ?? 0) / 100).toFixed(2)} (aggregate of plan amounts; not recognized revenue).</p>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">Customer</th><th className="p-3">Plan</th><th className="p-3">Status</th><th className="p-3">Created</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-border">
                <td className="p-3 text-xs">{row.user.email}</td>
                <td className="p-3 text-xs">{row.plan.name}</td>
                <td className="p-3"><Badge variant={row.status === "ACTIVE" ? "default" : "secondary"} className="font-normal">{row.status.toLowerCase().replaceAll("_", " ")}</Badge></td>
                <td className="p-3 text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "short" }).format(row.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Entitlement status per customer is available on the user detail page — payment amounts and provider references are never exposed here beyond verified records.</p>
    </div>
  );
}
