import { jsonResult } from "@/lib/api";
import { runDueReminders } from "@/modules/live/reminders";

/**
 * POST /api/live/reminders/run — idempotent reminder sweep for real
 * schedulers (Windows Task Scheduler, Vercel Cron, k8s CronJob). Protected
 * by LIVE_REMINDER_CRON_SECRET; without a scheduler the sweep also runs
 * opportunistically when members open live-learning pages.
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.LIVE_REMINDER_CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || provided.length === 0 || provided !== secret) {
    return jsonResult({ ok: false as const, error: { code: "FORBIDDEN" as const, message: "Unauthorized." } }, 401);
  }
  const outcome = await runDueReminders(new Date(), 100);
  return jsonResult({ ok: true as const, data: outcome });
}
