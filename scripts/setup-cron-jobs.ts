/**
 * Creates or updates the cron-job.org jobs that drive scheduled academy work.
 *
 *   npm run cron:setup            # create/update the three jobs
 *   npm run cron:setup -- --dry-run
 *
 * Requires (from the environment or .env):
 *   CRON_JOB_ORG_API_KEY  API key from console.cron-job.org → Settings
 *   CRON_SECRET           same bearer token the app validates (16+ chars)
 *   APP_URL               public origin reachable from the internet
 *
 * Idempotent: jobs are matched by title, so re-running updates the existing
 * job instead of creating duplicates. The secret is only sent to the app and
 * to cron-job.org's API; it is never printed.
 */
import { config as loadEnv } from "dotenv";
import { CRON_JOBS } from "../src/config/cron-jobs";

loadEnv({ path: ".env.local" });
loadEnv();

const ENDPOINT = "https://api.cron-job.org";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "::1"]);

interface ExistingJob {
  jobId: number;
  title: string;
  url: string;
  enabled: boolean;
  lastStatus?: number;
  lastExecution?: number;
}

function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function isLocal(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    if (LOCAL_HOSTS.has(host) || host.endsWith(".local")) return true;
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!v4) return false;
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
  } catch {
    return true;
  }
}

async function api<T>(apiKey: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${ENDPOINT}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  if (!response.ok) {
    fail(
      `cron-job.org ${init.method ?? "GET"} ${path} → ${response.status}: ${text.slice(0, 300)}`,
    );
  }
  return (text ? JSON.parse(text) : {}) as T;
}

async function main(): Promise<void> {
  const apiKey = process.env.CRON_JOB_ORG_API_KEY?.trim();
  const secret = (process.env.CRON_SECRET ?? process.env.LIVE_REMINDER_CRON_SECRET)?.trim();
  const rawOrigin =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    "";

  if (!apiKey) {
    fail(
      "CRON_JOB_ORG_API_KEY is not set. Create an API key at https://console.cron-job.org → Settings, then add it to .env.",
    );
  }
  if (!secret) {
    fail("CRON_SECRET is not set. Generate one with `openssl rand -base64 32` and add it to .env.");
  }
  if (secret.length < 16) {
    fail("CRON_SECRET must be at least 16 characters.");
  }

  const origin = rawOrigin.replace(/\/+$/, "");
  if (!origin) {
    fail(
      "APP_URL is not set. Scheduled jobs need a public origin (e.g. https://academy.example.com).",
    );
  }
  if (isLocal(origin)) {
    fail(
      `APP_URL is ${origin}, which cron-job.org cannot reach. Deploy the app (or expose it through a tunnel) and set APP_URL to that public origin.`,
    );
  }

  const dryRun = process.argv.includes("--dry-run");

  const listing = await api<{ jobs: ExistingJob[] }>(apiKey, "/jobs");
  const existing = new Map(listing.jobs.map((job) => [job.title, job]));

  console.log(`\nScheduler origin: ${origin}`);
  console.log(`Jobs defined in src/config/cron-jobs.ts: ${CRON_JOBS.length}\n`);

  let created = 0;
  let updated = 0;

  for (const definition of CRON_JOBS) {
    const url = `${origin}${definition.path}`;
    const payload = {
      job: {
        title: definition.title,
        url,
        enabled: true,
        saveResponses: false,
        requestMethod: 0, // GET — supported by /api/cron/[job]
        schedule: definition.schedule,
        extendedData: {
          headers: { Authorization: `Bearer ${secret}` },
        },
      },
    };

    const current = existing.get(definition.title);
    if (current) {
      console.log(`• update  ${definition.title}`);
      console.log(`          ${url}`);
      if (!dryRun) {
        await api(apiKey, `/jobs/${current.jobId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      updated += 1;
    } else {
      console.log(`• create  ${definition.title}`);
      console.log(`          ${url}`);
      if (!dryRun) {
        await api(apiKey, "/jobs", { method: "PUT", body: JSON.stringify(payload) });
        // Creation is rate-limited to 1/second on cron-job.org.
        await new Promise((resolve) => setTimeout(resolve, 1_100));
      }
      created += 1;
    }
  }

  if (dryRun) {
    console.log(`\nDry run: would create ${created}, update ${updated}. Nothing was sent.\n`);
  } else {
    console.log(`\nDone: ${created} created, ${updated} updated.`);
    console.log("Test a job once from the console, or run it by hand:");
    console.log(
      `  curl -H "Authorization: Bearer $CRON_SECRET" ${origin}${CRON_JOBS[0]?.path ?? "/api/cron/live-reminders"}`,
    );
    console.log("Scheduled endpoints also appear under Admin → System → Health.\n");
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
