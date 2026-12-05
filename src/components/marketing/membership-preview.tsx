import { SectionHeading } from "@/components/marketing/section-heading";
import { PricingCard, type MarketingPlanCard } from "@/components/marketing/pricing-card";
import { getPublicPlans } from "@/modules/billing/queries";
import { formatMinor } from "@/modules/billing/money";

const INTERVAL_SUFFIX: Record<string, string> = {
  MONTHLY: "/mo",
  QUARTERLY: "/quarter",
  YEARLY: "/yr",
  ONE_TIME: "",
};

/**
 * DB-backed membership preview. Prices and availability come from the same
 * plan records the checkout uses, so the homepage can never advertise a price
 * or a purchasable plan that the billing system does not actually have.
 */
export async function MembershipPreviewSection() {
  const plans = await getPublicPlans();

  const cards: MarketingPlanCard[] = plans.map((plan) => {
    const isFree = plan.slug === "free";
    const purchasable = plan.priceMinor > 0;
    return {
      id: plan.slug,
      name: plan.name,
      priceLabel: purchasable
        ? `${formatMinor(plan.priceMinor, plan.currency)}${INTERVAL_SUFFIX[plan.interval] ?? ""}`
        : isFree
          ? "Free"
          : "Price TBA",
      blurb: plan.description,
      features: plan.features.map((feature) => ({
        text: feature.label,
        included: feature.implemented,
      })),
      cta: isFree
        ? { label: "Create free account", href: "/register", enabled: true }
        : purchasable
          ? { label: "Subscribe with Paystack", href: `/checkout/${plan.slug}`, enabled: true }
          : { label: "Checkout opens with the announced price", href: "/pricing", enabled: false },
      highlight: plan.slug === "pro",
    };
  });

  return (
    <section id="pricing" className="scroll-mt-20 border-t border-border bg-card/40">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <SectionHeading
          eyebrow="Membership"
          title="Free to start. Pay only for depth."
          description="The Free plan is free forever. Pro is billed monthly through Paystack and unlocks premium courses, advanced learning paths and Pro features — the price shown here is the price checkout charges."
        />
        <div className="mt-10 grid gap-4 lg:grid-cols-2">
          {cards.map((plan) => (
            <PricingCard key={plan.id} plan={plan} />
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Compare every capability on the{" "}
          <a
            href="/pricing"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            pricing page
          </a>
          . No card is required for the free plan.
        </p>
      </div>
    </section>
  );
}
