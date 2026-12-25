import { z } from "zod";
import { jsonError, jsonOk, parseJsonBody } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { applyUnsubscribe } from "@/modules/communications/unsubscribe";
import { UNSUBSCRIBE_CATEGORIES } from "@/modules/communications/unsubscribe-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  token: z.string().min(10).max(2048),
  categories: z.array(z.enum(UNSUBSCRIBE_CATEGORIES)).optional(),
});

/** POST /api/unsubscribe — opt out of optional marketing/newsletter emails using a signed link token. */
export async function POST(request: Request): Promise<Response> {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = await rateLimit(`unsubscribe:${ip}`, { limit: 20, windowMs: 60 * 60_000 });
  if (!limit.allowed) {
    return jsonError({ code: "RATE_LIMITED", message: "Too many attempts. Try again later." });
  }
  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const input = schema.safeParse(parsed.body);
  if (!input.success) {
    return jsonError({ code: "VALIDATION", message: "Invalid unsubscribe request." });
  }
  const result = await applyUnsubscribe(input.data.token, input.data.categories);
  if (!result.ok) return jsonError({ code: "VALIDATION", message: result.message });
  return jsonOk(result);
}
