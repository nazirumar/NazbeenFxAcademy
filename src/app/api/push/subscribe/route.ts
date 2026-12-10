import { z } from "zod";
import { jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { db } from "@/lib/db";
import { getPushConfiguration } from "@/lib/push";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";

/**
 * POST   — register (or refresh) this browser's push subscription.
 * DELETE — remove it.
 *
 * Identity comes from the session only. An endpoint belongs to exactly one
 * user at a time: signing into another account on the same browser re-assigns
 * the endpoint to the new user, so the previous user stops receiving pushes.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .max(2048)
    .refine((value) => value.startsWith("https://"), "Endpoint must be an https URL.")
    .refine((value) => {
      try {
        new URL(value);
        return true;
      } catch {
        return false;
      }
    }, "Endpoint must be a valid URL."),
  keys: z.object({
    p256dh: z.string().trim().min(20).max(200),
    auth: z.string().trim().min(8).max(100),
  }),
  userAgent: z.string().trim().max(300).optional(),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(1).max(2048),
});

const MAX_SUBSCRIPTIONS_PER_USER = 20;

export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`push:subscribe:${user.id}`, API_RATE_LIMITS.pushSubscribe);
  if (!limiter.allowed) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "RATE_LIMITED" as const,
        message: "Too many subscription changes — try again later.",
      },
    });
  }

  if (!getPushConfiguration().configured) {
    return jsonResult(
      {
        ok: false as const,
        error: {
          code: "PROVIDER_ERROR" as const,
          message: "Web push is not configured on this deployment.",
        },
      },
      502,
    );
  }

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const body = subscribeSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "VALIDATION" as const,
        message: "That push subscription is not valid.",
        fields: body.error.flatten().fieldErrors as Record<string, string[]>,
      },
    });
  }

  await db.pushSubscription.upsert({
    where: { endpoint: body.data.endpoint },
    create: {
      userId: user.id,
      endpoint: body.data.endpoint,
      p256dh: body.data.keys.p256dh,
      auth: body.data.keys.auth,
      userAgent: body.data.userAgent ?? request.headers.get("user-agent") ?? null,
    },
    update: {
      userId: user.id,
      p256dh: body.data.keys.p256dh,
      auth: body.data.keys.auth,
      userAgent: body.data.userAgent ?? request.headers.get("user-agent") ?? null,
      failureCount: 0,
    },
  });

  // Keep the per-user device list bounded: drop the oldest rows beyond the cap.
  const excess = await db.pushSubscription.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    skip: MAX_SUBSCRIPTIONS_PER_USER,
    select: { id: true },
  });
  if (excess.length > 0) {
    await db.pushSubscription.deleteMany({ where: { id: { in: excess.map((row) => row.id) } } });
  }

  return jsonResult({ ok: true as const, data: { subscribed: true } });
}

export async function DELETE(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`push:subscribe:${user.id}`, API_RATE_LIMITS.pushSubscribe);
  if (!limiter.allowed) {
    return jsonResult({
      ok: false as const,
      error: {
        code: "RATE_LIMITED" as const,
        message: "Too many subscription changes — try again later.",
      },
    });
  }

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;
  const body = unsubscribeSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({
      ok: false as const,
      error: { code: "VALIDATION" as const, message: "An endpoint is required." },
    });
  }

  const deleted = await db.pushSubscription.deleteMany({
    where: { endpoint: body.data.endpoint, userId: user.id },
  });
  return jsonResult({ ok: true as const, data: { removed: deleted.count } });
}
