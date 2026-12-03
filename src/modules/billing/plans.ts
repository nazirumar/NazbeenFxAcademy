import "server-only";
import { db } from "@/lib/db";
import { fail, ok, type ApiResult } from "@/types/api";
import { intervalDetails } from "@/modules/billing/money";
import { PaymentProvider } from "@/modules/billing/paystack";

/**
 * Plan ↔ provider synchronization. Recurring plans get a Paystack Plan code
 * (documented interval values: monthly | quarterly | annually). When no key
 * is configured, sync is skipped with NOT_CONFIGURED — nothing is faked.
 */
export async function syncPlanToProvider(planId: string): Promise<ApiResult<{ providerPlanCode: string | null }>> {
  const plan = await db.membershipPlan.findUnique({
    where: { id: planId },
    select: { id: true, name: true, amountMinor: true, currency: true, interval: true, providerPlanCode: true },
  });
  if (!plan) return fail("NOT_FOUND", "Plan not found.");

  const { providerInterval } = intervalDetails(plan.interval);
  if (providerInterval === null) {
    // ONE_TIME plans charge per transaction — no provider plan needed.
    return ok({ providerPlanCode: null });
  }

  const provider = new PaymentProvider();
  if (!provider.isConfigured()) {
    return fail("CONFLICT", "Payment provider is not configured.");
  }
  if (plan.amountMinor <= 0) {
    return ok({ providerPlanCode: plan.providerPlanCode ?? null });
  }

  const created = await provider.createPlan({
    name: `Nazbeen ${plan.name}`,
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    interval: providerInterval,
  });
  if (!created.ok || !created.data?.plan_code) {
    return fail("PROVIDER_ERROR", created.error ?? "Provider plan creation failed.");
  }
  await db.membershipPlan.update({
    where: { id: planId },
    data: { providerPlanCode: created.data.plan_code },
  });
  return ok({ providerPlanCode: created.data.plan_code });
}
