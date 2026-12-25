import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { z } from "zod";
import { initializeCheckout } from "@/modules/billing/service";

const bodySchema = z.object({
  planSlug: z.string().trim().min(2).max(80),
  // Optional discount code; resolved server-side against the plan price.
  couponCode: z.string().trim().max(32).optional(),
  // Optional gift intent; the recipient redeems from their own account.
  gift: z
    .object({
      recipientEmail: z.string().trim().email().max(200),
      recipientName: z.string().trim().max(80).optional(),
      message: z.string().trim().max(500).optional(),
    })
    .optional(),
});

/** POST /api/billing/checkout — initialize a provider transaction server-side. */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limited = await rateLimit(`billing:checkout:${user.id}`, { limit: 10, windowMs: 60 * 60_000 });
  if (!limited.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Too many checkout attempts. Please try again later." } });
  }

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const body = bodySchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "VALIDATION" as const,
        message: "Body must be { planSlug, couponCode?, gift? }.",
      },
    });
  }

  const result = await initializeCheckout({
    userId: user.id,
    email: user.email ?? `${user.id}@users.noreply.nazbeen.example`,
    planSlug: body.data.planSlug,
    couponCode: body.data.couponCode,
    gift: body.data.gift,
  });
  return jsonResult(result);
}
