import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Subscriptions — Nazbeen Academy Admin" };

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-success/15 text-success ring-1 ring-success/30",
  PENDING: "bg-warning/15 text-warning ring-1 ring-warning/30",
  PAST_DUE: "bg-warning/15 text-warning ring-1 ring-warning/30",
  CANCELLED: "bg-muted text-muted-foreground",
  EXPIRED: "bg-muted text-muted-foreground",
  SUSPENDED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
};

export default async function AdminSubscriptionsPage(props: PageProps<"/admin/subscriptions">) {
  await requireMinimumRole("ADMIN", "/admin/subscriptions");
  const searchParams = await props.searchParams;
  const status = typeof searchParams.status === "string" && ["PENDING", "ACTIVE", "CANCELLED", "PAST_DUE", "EXPIRED", "SUSPENDED"].includes(searchParams.status)
    ? searchParams.status
    : undefined;

  const subscriptions = await db.subscription.findMany({
    where: status ? { status: status as "ACTIVE" } : undefined,
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true, status: true, interval: true, amountMinor: true, currency: true,
      startedAt: true, currentPeriodEnd: true, nextBillingDate: true, paidThrough: true,
      cancelAtPeriodEnd: true, providerSubscriptionCode: true,
      user: { select: { email: true, name: true } },
      plan: { select: { name: true } },
    },
  });
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions"
        description="Lifecycle states synchronized with verified provider events. Corrections are audit-logged; students keep paid-through access on cancellation."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Subscriptions" }]}
      />
      <form className="flex items-end gap-3 rounded-xl border border-border bg-card p-4" role="search">
        <div>
          <label htmlFor="subs-status" className="mb-1 block text-xs font-medium text-muted-foreground">Status</label>
          <select id="subs-status" name="status" defaultValue={status ?? ""} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="">All</option>
            {["PENDING", "ACTIVE", "CANCELLED", "PAST_DUE", "EXPIRED", "SUSPENDED"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">Apply</button>
      </form>
      {subscriptions.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No subscriptions match.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Student</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Interval</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Period end</th>
                <th className="px-4 py-3 font-medium">Paid through</th>
                <th className="px-4 py-3 font-medium">Provider code</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((subscription) => (
                <tr key={subscription.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 text-foreground">{subscription.user.name ?? subscription.user.email}</td>
                  <td className="px-4 py-3 text-muted-foreground">{subscription.plan.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{subscription.interval.toLowerCase()}</td>
                  <td className="px-4 py-3 tabular-nums text-foreground">{formatMinor(subscription.amountMinor, subscription.currency)}</td>
                  <td className="px-4 py-3 text-muted-foreground">{subscription.currentPeriodEnd ? dateFormatter.format(subscription.currentPeriodEnd) : "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {subscription.paidThrough ? dateFormatter.format(subscription.paidThrough) : "—"}
                    {subscription.cancelAtPeriodEnd ? " (not renewing)" : ""}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{subscription.providerSubscriptionCode ?? "—"}</td>
                  <td className="px-4 py-3"><Badge variant="secondary" className={STATUS_STYLES[subscription.status] ?? ""}>{subscription.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
