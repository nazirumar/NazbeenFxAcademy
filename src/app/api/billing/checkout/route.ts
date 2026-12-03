import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { z } from "zod";
import { initializeCheckout } from "@/modules/billing/service";

const bodySchema = z.object({ planSlug: z.string().trim().min(2).max(80) });

/** POST /api/billing/checkout — initialize a provider transaction server-side. */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const body = bodySchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Body must be { planSlug }." } });
  }

  const result = await initializeCheckout({ userId: user.id, email: user.email ?? `${user.id}@users.noreply.nazbeen.example`, planSlug: body.data.planSlug });
  return jsonResult(result);
}
