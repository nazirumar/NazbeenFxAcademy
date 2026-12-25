import { isCronJobName } from "@/config/cron-jobs";
import { jsonResult } from "@/lib/api";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { runCronJob } from "@/lib/cron";
import { env } from "@/lib/env";

/**
 * Scheduler entry point:
 * /api/cron/<live-reminders|subscriptions|weekly-digest|retention|communications>
 *
 * Authenticated with `Authorization: Bearer $CRON_SECRET`. GET and POST are
 * both accepted because cron-job.org defaults to GET while most other
 * schedulers (Vercel Cron, k8s) use POST. Every job is idempotent, so a retry
 * after a timeout is safe.
 *
 * Unconfigured email is not an error: the jobs still create in-app
 * notifications and report `emailed: 0`. A real failure returns 500 so the
 * scheduler's own failure notification fires.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function cronSecret(): string | null {
  return env.CRON_SECRET ?? env.LIVE_REMINDER_CRON_SECRET ?? null;
}

async function handle(
  request: Request,
  context: RouteContext<"/api/cron/[job]">,
): Promise<Response> {
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), cronSecret())) {
    return jsonResult(
      { ok: false as const, error: { code: "FORBIDDEN" as const, message: "Unauthorized." } },
      401,
    );
  }

  const { job } = await context.params;
  if (!isCronJobName(job)) {
    return jsonResult(
      {
        ok: false as const,
        error: { code: "NOT_FOUND" as const, message: "Unknown scheduled job." },
      },
      404,
    );
  }

  const summary = await runCronJob(job);
  return jsonResult({ ok: true as const, data: summary }, summary.ok ? 200 : 500);
}

export async function GET(
  request: Request,
  context: RouteContext<"/api/cron/[job]">,
): Promise<Response> {
  return handle(request, context);
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/cron/[job]">,
): Promise<Response> {
  return handle(request, context);
}
