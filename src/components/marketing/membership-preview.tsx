import { SectionHeading } from "@/components/marketing/section-heading";
import { PricingCard } from "@/components/marketing/pricing-card";
import { PRICING_PLANS } from "@/config/pricing-data";

export function MembershipPreviewSection() {
  return (
    <section id="pricing" className="scroll-mt-20 border-t border-border bg-card/40">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <SectionHeading
          eyebrow="Membership"
          title="Free to start. Pay only for depth."
          description="The Free plan is free forever. Paid tiers open together with the subscription system — prices are announced before anything is chargeable, and nothing here requires payment today."
        />
        <div className="mt-10 grid gap-4 lg:grid-cols-2">
          {PRICING_PLANS.filter((plan) => plan.id !== "mentorship").map((plan) => (
            <PricingCard key={plan.id} plan={plan} />
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          The future Mentorship plan is listed on the{" "}
          <a
            href="/pricing"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            pricing page
          </a>{" "}
          for transparency. No card is required for the free plan.
        </p>
      </div>
    </section>
  );
}
