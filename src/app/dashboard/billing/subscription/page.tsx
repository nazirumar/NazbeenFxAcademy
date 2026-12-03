import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getBillingOverview } from "@/modules/billing/queries";
import { ENTITLEMENT_CATALOG } from "@/modules/billing/entitlements";
import { formatMinor } from "@/modules/billing/money";
import { SubscriptionActions } from "@/components/billing/subscription-actions";

export const metadata = { title: "Subscription — Nazbeen Academy" };

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-success/15 text-success ring-1 ring-success/30",
  PENDING: "bg-warning/15 text-warning ring-1 ring-warning/30",
  PAST_DUE: "bg-warning/15 text-warning ring-1 ring-warning/30",
  CANCELLED: "bg-muted text-muted-foreground",
  EXPIRED: "bg-muted text-muted-foreground",
  SUSPENDED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
};

export default async function SubscriptionPage() {
  const user = await requireAuthenticatedUser("/dashboard/billing/subscription");
  const { subscription, entitlements } = await getBillingOverview(user.id);
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription"
        description="Lifecycle details. State is synchronized with verified provider events and reconciliation — never assumed from redirects."
        crumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Billing", href: "/dashboard/billing" },
          { label: "Subscription" },
        ]}
      />
      {!subscription ? (
        <Card>
          <CardContent className="space-y-3 p-8 text-center">
            <p className="text-sm text-muted-foreground">No subscription yet — you are on the free tier.</p>
            <Button size="sm" asChild><Link href="/pricing">See plans</Link></Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardContent className="space-y-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-foreground">{subscription.plan.name}</h2>
                <Badge variant="secondary" className={STATUS_STYLES[subscription.status] ?? ""}>{subscription.status}</Badge>
              </div>
              <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Billing interval</dt>
                <dd className="text-foreground">{subscription.interval === "ONE_TIME" ? "One-time" : subscription.interval.toLowerCase()}</dd>
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="text-foreground tabular-nums">{formatMinor(subscription.amountMinor, subscription.currency)}</dd>
                <dt className="text-muted-foreground">Start date</dt>
                <dd className="text-foreground">{subscription.startedAt ? dateFormatter.format(subscription.startedAt) : "—"}</dd>
                <dt className="text-muted-foreground">Current period</dt>
                <dd className="text-foreground">
                  {subscription.currentPeriodStart && subscription.currentPeriodEnd
                    ? `${dateFormatter.format(subscription.currentPeriodStart)} → ${dateFormatter.format(subscription.currentPeriodEnd)}`
                    : "—"}
                </dd>
                <dt className="text-muted-foreground">Next billing date</dt>
                <dd className="text-foreground">{subscription.nextBillingDate ? dateFormatter.format(subscription.nextBillingDate) : "—"}</dd>
                <dt className="text-muted-foreground">Provider</dt>
                <dd className="text-foreground">{subscription.provider}{subscription.cancelAtPeriodEnd ? " · renewal cancelled" : ""}</dd>
              </dl>
              <SubscriptionActions
                subscriptionId={subscription.id}
                status={subscription.status}
                cancelAtPeriodEnd={subscription.cancelAtPeriodEnd}
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-3 p-6">
              <h2 className="text-sm font-semibold text-foreground">Included access</h2>
              <ul className="space-y-2 text-sm">
                {entitlements.map((entitlement) => (
                  <li key={entitlement.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                    <span className="text-foreground">{ENTITLEMENT_CATALOG[entitlement.feature]?.label ?? entitlement.feature}</span>
                    <span className="text-xs text-muted-foreground">
                      {entitlement.expiresAt ? `until ${dateFormatter.format(entitlement.expiresAt)}` : "no expiry"}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Paid-through policy: cancelling stops renewals; access continues until the paid period ends.
                Renewal failures mark the subscription PAST_DUE without cutting paid-for access.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
