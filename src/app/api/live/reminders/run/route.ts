import { jsonResult } from "@/lib/api";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { runCronJob } from "@/lib/cron";
import { env } from "@/lib/env";

/**
 * Legacy reminder sweep. Kept so existing scheduler entries keep working; new
 * setups should call /api/cron/live-reminders instead (same job, same
 * idempotency, constant-time bearer check).
 */
export async function POST(request: Request): Promise<Response> {
  const secret = env.LIVE_REMINDER_CRON_SECRET ?? env.CRON_SECRET ?? null;
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), secret)) {
    return jsonResult(
      { ok: false as const, error: { code: "FORBIDDEN" as const, message: "Unauthorized." } },
      401,
    );
  }
  const summary = await runCronJob("live-reminders");
  return jsonResult({ ok: true as const, data: summary }, summary.ok ? 200 : 500);
}
