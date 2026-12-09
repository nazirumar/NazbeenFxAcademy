import Link from "next/link";
import { CreditCard, Gift, Receipt, Wallet } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getBillingOverview } from "@/modules/billing/queries";
import { ENTITLEMENT_CATALOG } from "@/modules/billing/entitlements";
import { formatMinor } from "@/modules/billing/money";
import { SubscriptionActions } from "@/components/billing/subscription-actions";
import { getProvider } from "@/modules/billing/service";

export const metadata = { title: "Billing — Nazbeen Academy" };

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-success/15 text-success ring-1 ring-success/30",
  PENDING: "bg-warning/15 text-warning ring-1 ring-warning/30",
  PAST_DUE: "bg-warning/15 text-warning ring-1 ring-warning/30",
  CANCELLED: "bg-muted text-muted-foreground",
  EXPIRED: "bg-muted text-muted-foreground",
  SUSPENDED: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
  PAID: "bg-success/15 text-success ring-1 ring-success/30",
  REDEEMED: "bg-success/15 text-success ring-1 ring-success/30",
  REFUNDED: "bg-muted text-muted-foreground",
};

export default async function BillingPage() {
  const user = await requireAuthenticatedUser("/dashboard/billing");
  const { subscription, payments, entitlements, gifts } = await getBillingOverview(user.id);
  const providerConfigured = getProvider().isConfigured();
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing"
        description="Your membership, subscription state and payment history. Access follows verified payments only."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Billing" }]}
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/dashboard/billing/history">History</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/dashboard/billing/subscription">Subscription</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/pricing">Plans</Link>
            </Button>
          </div>
        }
      />

      {!providerConfigured ? (
        <p className="rounded-lg border border-border bg-secondary/40 px-4 py-3 text-xs text-muted-foreground">
          Online payments are not configured in this environment yet — checkout is closed and no
          payment flows are simulated. Plan information remains accurate on the pricing page.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-4 p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Wallet className="size-4 text-primary" aria-hidden="true" /> Current membership
            </h2>
            {subscription ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold text-foreground">
                      {subscription.plan.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {subscription.interval === "ONE_TIME"
                        ? "One-time purchase"
                        : `${subscription.interval.toLowerCase()} billing`}{" "}
                      · {formatMinor(subscription.amountMinor, subscription.currency)}
                    </p>
                  </div>
                  <Badge variant="secondary" className={STATUS_STYLES[subscription.status] ?? ""}>
                    {subscription.status}
                  </Badge>
                </div>
                <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-xs">
                  <dt className="text-muted-foreground">Started</dt>
                  <dd className="text-foreground">
                    {subscription.startedAt ? dateFormatter.format(subscription.startedAt) : "—"}
                  </dd>
                  <dt className="text-muted-foreground">Current period</dt>
                  <dd className="text-foreground">
                    {subscription.currentPeriodStart && subscription.currentPeriodEnd
                      ? `${dateFormatter.format(subscription.currentPeriodStart)} → ${dateFormatter.format(subscription.currentPeriodEnd)}`
                      : "—"}
                  </dd>
                  <dt className="text-muted-foreground">Next billing date</dt>
                  <dd className="text-foreground">
                    {subscription.nextBillingDate
                      ? dateFormatter.format(subscription.nextBillingDate)
                      : "—"}
                  </dd>
                  {subscription.paidThrough ? (
                    <>
                      <dt className="text-muted-foreground">Access paid through</dt>
                      <dd className="text-foreground">
                        {dateFormatter.format(subscription.paidThrough)}
                      </dd>
                    </>
                  ) : null}
                </dl>
                <SubscriptionActions
                  subscriptionId={subscription.id}
                  status={subscription.status}
                  cancelAtPeriodEnd={subscription.cancelAtPeriodEnd}
                />
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  No subscription yet — you are on the free tier.
                </p>
                <Button size="sm" asChild>
                  <Link href="/pricing">See plans</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-6">
            <h2 className="text-sm font-semibold text-foreground">Active entitlements</h2>
            {entitlements.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Free tier — free courses and public resources. Verified membership adds premium
                curriculum access automatically.
              </p>
            ) : (
              <ul className="space-y-2">
                {entitlements.map((entitlement) => (
                  <li
                    key={entitlement.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <span className="text-foreground">
                      {ENTITLEMENT_CATALOG[entitlement.feature]?.label ?? entitlement.feature}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {entitlement.expiresAt
                        ? `until ${dateFormatter.format(entitlement.expiresAt)}`
                        : "no expiry"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              Entitlements come from verified payments, admin grants with audit trail, or an active
              subscription — never from browser state.
            </p>
          </CardContent>
        </Card>
      </div>

      {gifts.length > 0 ? (
        <Card>
          <CardContent className="p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Gift className="size-4 text-primary" aria-hidden="true" /> Gifts you purchased
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Membership starts when the recipient redeems the code from their own account.
            </p>
            <ul className="mt-3 space-y-2">
              {gifts.map((gift) => (
                <li
                  key={gift.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {gift.plan.name} for {gift.recipientEmail}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">{gift.code}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {gift.status === "PAID"
                        ? `redeem by ${dateFormatter.format(gift.expiresAt)}`
                        : gift.redeemedAt
                          ? `redeemed ${dateFormatter.format(gift.redeemedAt)}`
                          : "not redeemable"}
                    </span>
                    <Badge variant="secondary" className={STATUS_STYLES[gift.status] ?? ""}>
                      {gift.status}
                    </Badge>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/gift/${gift.code}`}>Open</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Receipt className="size-4 text-primary" aria-hidden="true" /> Recent payments
          </h2>
          {payments.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No payments yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {payments.slice(0, 5).map((payment) => (
                <li
                  key={payment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {payment.plan?.name ?? "Payment"} ·{" "}
                      {formatMinor(payment.amountMinor, payment.currency)}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">{payment.reference}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {dateFormatter.format(payment.createdAt)}
                    </span>
                    <Badge variant="secondary" className={STATUS_STYLES[payment.status] ?? ""}>
                      {payment.status}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <CreditCard className="size-3.5" aria-hidden="true" />
            Card details live with Paystack — we store only reference, amount, status, channel and
            the last-4 digits the provider returns.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
