import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckoutSummary } from "@/components/billing/checkout-summary";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { effectivePrice, formatMinor, intervalDetails } from "@/modules/billing/money";

export const metadata = { title: "Checkout — Nazbeen Academy" };

/**
 * Checkout — authenticates, loads the plan from the DB, validates
 * availability, and initializes the provider transaction server-side. The
 * browser never supplies amounts, plan ids or success states.
 */
export default async function CheckoutPage(props: PageProps<"/checkout/[planSlug]">) {
  const user = await requireAuthenticatedUser("/pricing");
  const { planSlug } = await props.params;
  const search = await props.searchParams;
  const couponPrefill = typeof search.coupon === "string" ? search.coupon : undefined;
  const giftDefault = search.gift === "1";

  const plan = await db.membershipPlan.findUnique({
    where: { slug: planSlug },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      currency: true,
      amountMinor: true,
      promoAmountMinor: true,
      promoStartsAt: true,
      promoEndsAt: true,
      interval: true,
      features: true,
      status: true,
      isPublic: true,
    },
  });
  if (!plan || plan.status !== "ACTIVE" || !plan.isPublic) notFound();

  const price = effectivePrice(plan);
  const { periodDays } = intervalDetails(plan.interval);
  const features = Array.isArray(plan.features)
    ? (plan.features.filter((f) => typeof f === "string") as string[])
    : [];

  // No purchasable price configured yet (e.g. Pro before the price is set
  // by an admin) — honest state, nothing invented.
  const purchasable = price.amountMinor > 0;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader
        title={`Checkout — ${plan.name}`}
        description="Payments are processed by Paystack. Prices come from the platform's own records; the payment provider page confirms the amount before you pay."
        crumbs={[{ label: "Pricing", href: "/pricing" }, { label: "Checkout" }]}
      />

      <Card>
        <CardContent className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">{plan.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {plan.interval === "ONE_TIME"
                  ? "One-time purchase"
                  : `Billed ${plan.interval.toLowerCase()}`}
                {periodDays > 0 ? ` · every ${periodDays} days` : ""}
              </p>
            </div>
            <div className="text-right">
              {purchasable ? (
                <>
                  <p className="text-lg font-semibold text-foreground tabular-nums">
                    {formatMinor(price.amountMinor, plan.currency)}
                  </p>
                  {price.usingPromo ? (
                    <p className="text-xs text-muted-foreground">
                      <span className="line-through">
                        {formatMinor(plan.amountMinor, plan.currency)}
                      </span>{" "}
                      promotional price
                    </p>
                  ) : null}
                </>
              ) : (
                <Badge variant="secondary">Price to be announced</Badge>
              )}
            </div>
          </div>

          <ul className="space-y-1.5 text-sm text-muted-foreground">
            {features.map((feature) => (
              <li key={feature} className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>

          {purchasable ? (
            <CheckoutSummary
              planSlug={plan.slug}
              currency={plan.currency}
              listAmountMinor={price.amountMinor}
              recurring={plan.interval !== "ONE_TIME"}
              couponPrefill={couponPrefill}
              giftDefault={giftDefault}
            />
          ) : (
            <p className="rounded-lg border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
              This plan is not purchasable yet — the price has not been set. Nothing here is
              simulated; the admin team configures pricing before checkout opens.
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            By continuing you agree that recurring plans renew on the terms shown above, and that
            cancellation keeps access until the end of the paid period. Full details on the{" "}
            <Link href="/pricing" className="text-primary underline-offset-4 hover:underline">
              pricing page
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
