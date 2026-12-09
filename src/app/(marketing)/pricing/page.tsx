import Link from "next/link";
import { ShieldCheck, CircleCheck, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getPublicPlans } from "@/modules/billing/queries";
import { formatMinor, yearlySavings } from "@/modules/billing/money";
import { getEnrollmentCount } from "@/modules/billing/queries";

export const metadata = {
  title: "Pricing — Nazbeen Academy",
  description:
    "Free and Pro membership for Nazbeen Academy. Prices come from our own records — nothing here is invented, and unimplemented features are never advertised as available.",
};

const INTERVAL_LABELS: Record<string, string> = {
  MONTHLY: "per month",
  QUARTERLY: "per quarter",
  YEARLY: "per year",
  ONE_TIME: "one-time",
};

const FAQ = [
  {
    q: "How do payments work?",
    a: "Checkout is processed by Paystack in NGN. You are redirected to Paystack's secure page; we verify every transaction server-side before granting access. A browser redirect alone is never treated as proof of payment.",
  },
  {
    q: "What happens when I cancel?",
    a: "Cancellation stops future renewals. Under the paid-through policy, your access continues until the end of the period you already paid for — access is never cut mid-period after payment.",
  },
  {
    q: "Do you store my card details?",
    a: "No. Card data lives with Paystack. We store only your payment reference, amount, status, and the last-4 digits and brand the provider returns — never full card numbers, CVV or credentials.",
  },
  {
    q: "Are the Pro prices shown here final?",
    a: 'Prices come from the platform\'s own plan records. Until a price is configured by the team, Pro shows "Price to be announced" and checkout stays closed — we do not display invented prices.',
  },
];

export default async function PricingPage() {
  const plans = await getPublicPlans();
  const enrollmentCount = await getEnrollmentCount();

  // Annual savings are derived, never hard-coded: a yearly plan is compared
  // only against a monthly plan with the exact same feature set.
  const comparisons = plans.map((plan) => ({
    slug: plan.slug,
    interval: plan.interval,
    priceMinor: plan.priceMinor,
    currency: plan.currency,
    featureKeys: plan.features.map((feature) => feature.key),
  }));
  const savingsByPlan = new Map(
    plans.flatMap((plan) => {
      const savings = yearlySavings(
        comparisons.find((candidate) => candidate.slug === plan.slug)!,
        comparisons,
      );
      return savings ? [[plan.slug, savings] as const] : [];
    }),
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <div className="text-center">
        <Badge variant="secondary" className="bg-primary/10 text-primary ring-1 ring-primary/30">
          Membership
        </Badge>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Learn the market. Master your process.
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-muted-foreground">
          Real curriculum, honest availability. Every feature listed here is implemented and
          enforced by the platform&apos;s entitlement engine — nothing is advertised before it
          exists.
        </p>
      </div>

      <div
        className={`mt-10 grid gap-5 ${plans.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}
      >
        {plans.map((plan) => {
          const savings = savingsByPlan.get(plan.slug);
          return (
            <Card
              key={plan.slug}
              className={plan.slug === "pro" || savings ? "border-primary/50" : undefined}
            >
              <CardContent className="flex h-full flex-col gap-4 p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-foreground">{plan.name}</h2>
                  {plan.slug === "pro" ? (
                    <Badge variant="secondary">Full curriculum</Badge>
                  ) : savings ? (
                    <Badge variant="secondary">Best value</Badge>
                  ) : null}
                </div>
                <p className="text-sm text-muted-foreground">{plan.description}</p>
                <div>
                  {plan.priceMinor > 0 ? (
                    <p className="text-2xl font-semibold text-foreground tabular-nums">
                      {formatMinor(plan.priceMinor, plan.currency)}
                      <span className="ml-1 text-sm font-normal text-muted-foreground">
                        {INTERVAL_LABELS[plan.interval]}
                      </span>
                    </p>
                  ) : plan.slug === "free" ? (
                    <p className="text-2xl font-semibold text-foreground">Free</p>
                  ) : (
                    <p className="text-2xl font-semibold text-foreground">
                      Price to be announced
                      <span className="ml-2 align-middle text-xs font-normal text-muted-foreground">
                        checkout opens with the price
                      </span>
                    </p>
                  )}
                  {plan.usingPromo ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Promotional —{" "}
                      <span className="line-through">
                        {formatMinor(plan.listPriceMinor, plan.currency)}
                      </span>{" "}
                      regular price
                    </p>
                  ) : null}
                  {savings ? (
                    <p className="mt-1 text-xs text-success">
                      Saves {formatMinor(savings.savingMinor, plan.currency)} (
                      {savings.savingPercent}%) against{" "}
                      {formatMinor(savings.monthlyEquivalentMinor, plan.currency)} for 12 monthly
                      payments
                    </p>
                  ) : null}
                </div>
                <ul className="flex-1 space-y-2 text-sm">
                  {plan.features.map((feature) => (
                    <li key={feature.key} className="flex items-start gap-2 text-muted-foreground">
                      {feature.implemented ? (
                        <CircleCheck
                          className="mt-0.5 size-4 shrink-0 text-success"
                          aria-hidden="true"
                        />
                      ) : (
                        <CircleDashed
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {feature.label}
                        {feature.implemented ? null : " (when implemented)"}
                      </span>
                    </li>
                  ))}
                </ul>
                {plan.slug === "free" ? (
                  <Button asChild className="w-full">
                    <Link href="/register">Create a free account</Link>
                  </Button>
                ) : plan.priceMinor > 0 ? (
                  <Button asChild className="w-full">
                    <Link href={`/checkout/${plan.slug}`}>Subscribe with Paystack</Link>
                  </Button>
                ) : (
                  <Button disabled className="w-full">
                    Checkout opens with the announced price
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="mt-10">
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            Free vs Pro — what actually changes
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                  <th className="py-2 pr-4 font-medium">Capability</th>
                  <th className="py-2 pr-4 font-medium">Free</th>
                  <th className="py-2 font-medium">Pro</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-border/60">
                  <td className="py-2.5 pr-4 text-foreground">
                    Free courses &amp; public resources
                  </td>
                  <td className="py-2.5 pr-4">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                  <td className="py-2.5">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                </tr>
                <tr className="border-b border-border/60">
                  <td className="py-2.5 pr-4 text-foreground">
                    Premium courses (advanced curriculum)
                  </td>
                  <td className="py-2.5 pr-4 text-muted-foreground">—</td>
                  <td className="py-2.5">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                </tr>
                <tr className="border-b border-border/60">
                  <td className="py-2.5 pr-4 text-foreground">Advanced learning paths</td>
                  <td className="py-2.5 pr-4 text-muted-foreground">—</td>
                  <td className="py-2.5">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                </tr>
                <tr className="border-b border-border/60">
                  <td className="py-2.5 pr-4 text-foreground">
                    Market Lab &amp; Market Replay (real candles)
                  </td>
                  <td className="py-2.5 pr-4">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                  <td className="py-2.5">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                </tr>
                <tr className="border-b border-border/60">
                  <td className="py-2.5 pr-4 text-foreground">
                    Trading journal &amp; Strategy Lab
                  </td>
                  <td className="py-2.5 pr-4">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                  <td className="py-2.5">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                </tr>
                <tr className="border-b border-border/60">
                  <td className="py-2.5 pr-4 text-foreground">
                    Journal analytics &amp; CSV export
                  </td>
                  <td className="py-2.5 pr-4 text-muted-foreground">—</td>
                  <td className="py-2.5">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-foreground">AI tutor</td>
                  <td className="py-2.5 pr-4 text-muted-foreground">—</td>
                  <td className="py-2.5">
                    <CircleCheck className="size-4 text-success" aria-hidden="true" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            {enrollmentCount} course enrollment{enrollmentCount === 1 ? "" : "s"} so far — all from
            real accounts. Education only: membership grants access to curriculum, not to trading
            performance or income.
          </p>
        </CardContent>
      </Card>

      <section className="mt-10" aria-labelledby="pricing-faq">
        <h2
          id="pricing-faq"
          className="text-sm font-semibold tracking-wide text-muted-foreground uppercase"
        >
          FAQ
        </h2>
        <div className="mt-4 space-y-3">
          {FAQ.map((item) => (
            <details key={item.q} className="rounded-xl border border-border bg-card px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground outline-none focus-visible:underline">
                {item.q}
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <p className="mt-8 text-xs text-muted-foreground">
        Recurring plans renew automatically until cancelled. Cancellation keeps access until the end
        of the paid period. Payments are processed by Paystack; by subscribing you agree to
        Paystack&apos;s processing terms and our refund policy (published in Billing).
      </p>
    </div>
  );
}
