import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { GrantEntitlementForm } from "@/components/billing/grant-entitlement-form";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { ENTITLEMENT_CATALOG } from "@/modules/billing/entitlements";
import { formatMinor } from "@/modules/billing/money";

export const metadata = { title: "Memberships — Nazbeen Academy Admin" };

export default async function AdminMembershipsPage() {
  await requireMinimumRole("ADMIN", "/admin/memberships");

  const [activeSubs, planRows, entitlementCount] = await Promise.all([
    db.subscription.findMany({
      where: { status: { in: ["ACTIVE", "PAST_DUE", "CANCELLED"] } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        status: true,
        interval: true,
        amountMinor: true,
        currency: true,
        startedAt: true,
        paidThrough: true,
        cancelAtPeriodEnd: true,
        user: { select: { email: true, name: true } },
        plan: { select: { name: true } },
      },
    }),
    db.membershipPlan.findMany({ orderBy: { displayOrder: "asc" } }),
    db.entitlement.count({ where: { status: "ACTIVE" } }),
  ]);
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Memberships"
        description="Subscriptions, plans and entitlement grants. Access follows verified payments only; grants are audited."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Memberships" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/admin/memberships/plans">Plans</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/admin/memberships/coupons">Coupons</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/admin/memberships/gifts">Gifts</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Subscriptions shown</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{activeSubs.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Plans</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{planRows.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Active entitlements</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{entitlementCount}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Subscriptions</h2>
          {activeSubs.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No subscriptions yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {activeSubs.map((subscription) => (
                <li
                  key={subscription.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {subscription.user.name ?? subscription.user.email}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {subscription.plan.name} · {subscription.interval.toLowerCase()} ·{" "}
                      {formatMinor(subscription.amountMinor, subscription.currency)}
                      {subscription.paidThrough
                        ? ` · paid through ${dateFormatter.format(subscription.paidThrough)}`
                        : ""}
                    </p>
                  </div>
                  <Badge variant="secondary">{subscription.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Grant an entitlement (audited)</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Only implemented features can be granted. Grants expire automatically and are written to
            the audit log.
          </p>
          <div className="mt-3 max-w-xl">
            <GrantEntitlementForm
              features={Object.entries(ENTITLEMENT_CATALOG).map(([key, value]) => ({
                key,
                label: value.label,
                implemented: value.implemented,
              }))}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
