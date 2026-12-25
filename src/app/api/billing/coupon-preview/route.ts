import { z } from "zod";
import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { effectivePrice } from "@/modules/billing/money";
import { resolveCouponForPlan } from "@/modules/billing/coupons";
import { fail } from "@/types/api";

const bodySchema = z.object({
  planSlug: z.string().trim().min(2).max(80),
  code: z.string().trim().min(1).max(32),
});

/**
 * POST /api/billing/coupon-preview — server-side discount preview.
 *
 * Amounts are never computed in the browser: the client shows what this route
 * returns and the checkout endpoint re-resolves the code before charging.
 */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limited = await rateLimit(`billing:coupon-preview:${user.id}`, { limit: 30, windowMs: 60 * 60_000 });
  if (!limited.allowed) {
    return jsonResult(fail("RATE_LIMITED", "Too many coupon checks. Please try again later."));
  }

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const body = bodySchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult(fail("VALIDATION", "Body must be { planSlug, code }."));
  }

  const plan = await db.membershipPlan.findUnique({
    where: { slug: body.data.planSlug },
    select: {
      id: true,
      slug: true,
      currency: true,
      amountMinor: true,
      promoAmountMinor: true,
      promoStartsAt: true,
      promoEndsAt: true,
      status: true,
      isPublic: true,
    },
  });
  if (!plan || plan.status !== "ACTIVE" || !plan.isPublic) {
    return jsonResult(fail("NOT_FOUND", "This plan is not available."));
  }

  const price = effectivePrice(plan);
  const resolved = await resolveCouponForPlan({
    code: body.data.code,
    userId: user.id,
    plan: { id: plan.id, slug: plan.slug, currency: plan.currency, amountMinor: price.amountMinor },
  });
  if (!resolved.ok) return jsonResult(resolved);

  return jsonResult({
    ok: true as const,
    data: {
      code: resolved.data.code,
      description: resolved.data.description,
      discountMinor: resolved.data.amountOffMinor,
      totalMinor: resolved.data.totalMinor,
      currency: plan.currency,
    },
  });
}
