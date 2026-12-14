import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { TestEmailForm } from "@/components/admin/email-test-form";
import { TestTelegramForm } from "@/components/admin/telegram-test-form";
import { getAppBaseUrl } from "@/lib/app-url";
import { requireMinimumRole } from "@/lib/authorization";
import { getCronStatuses } from "@/lib/cron";
import { env } from "@/lib/env";
import { getTelegramConfiguration } from "@/lib/telegram";
import { getSystemHealth } from "@/modules/admin/observability";

export const metadata = { title: "System health — Admin" };

const STATUS_VARIANT: Record<string, "default" | "destructive" | "secondary" | "outline"> = {
  HEALTHY: "default",
  DEGRADED: "secondary",
  UNAVAILABLE: "destructive",
  NOT_CONFIGURED: "outline",
  UNKNOWN: "outline",
};

function formatRun(at: Date | null): string {
  if (!at) return "never";
  return new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(at);
}

export default async function AdminSystemHealthPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/system/health");
  const result = await getSystemHealth(admin);
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const { components, version, uptimeSeconds, checkedAt } = result.data;
  const jobs = await getCronStatuses();
  const schedulerConfigured = Boolean(env.CRON_SECRET ?? env.LIVE_REMINDER_CRON_SECRET);
  const telegram = getTelegramConfiguration();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Operational health"
        description={`Version ${version} · uptime ${Math.floor(uptimeSeconds / 3600)}h ${Math.floor((uptimeSeconds % 3600) / 60)}m · checked ${new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "medium" }).format(new Date(checkedAt))}. Every status below is actually checked — unconfigured services say so; no credentials, hostnames or raw errors are exposed.`}
        crumbs={[
          { label: "Admin", href: "/admin" },
          { label: "System", href: "/admin" },
          { label: "Health" },
        ]}
      />
      <ul className="space-y-2">
        {components.map((component) => (
          <li
            key={component.name}
            className="bg-surface flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm"
          >
            <div>
              <span className="font-medium">{component.name}</span>
              <p className="text-xs text-muted-foreground">
                {component.detail}
                {component.latencyMs !== undefined ? ` · ${component.latencyMs}ms` : ""}
              </p>
            </div>
            <Badge variant={STATUS_VARIANT[component.status] ?? "outline"} className="font-normal">
              {component.status}
            </Badge>
          </li>
        ))}
      </ul>

      <p className="text-xs text-muted-foreground">
        Rate-limit breaches are recorded as <code className="font-mono">RATE_LIMIT_HIT</code>{" "}
        security events and forwarded to the owner Telegram chat when configured — at most one per
        policy+subject per 15 minutes, with a global alert budget. Review and escalate them in{" "}
        <Link href="/admin/security" className="text-primary underline">
          Security events
        </Link>
        .
      </p>

      <section className="bg-surface space-y-3 rounded-xl border border-border p-4">
        <div>
          <h2 className="text-sm font-medium">Scheduled jobs</h2>
          <p className="text-xs text-muted-foreground">
            An external scheduler calls the authenticated endpoints below. Last run comes from the
            audit log — this app has no in-memory scheduler.{" "}
            {schedulerConfigured
              ? `Base URL: ${getAppBaseUrl()}`
              : "Set CRON_SECRET to authorize calls, then create the jobs at cron-job.org (docs/setup.md)."}
          </p>
        </div>
        <ul className="space-y-2">
          {jobs.map((job) => (
            <li
              key={job.name}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
            >
              <div>
                <span className="font-medium">{job.name}</span>
                <p className="text-xs text-muted-foreground">
                  {job.cadence} · <code className="font-mono">{job.path}</code>
                  {job.lastSummary ? ` · ${job.lastSummary}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  Last run {formatRun(job.lastRunAt)}
                </span>
                <Badge
                  variant={job.lastOk === null ? "outline" : job.lastOk ? "default" : "destructive"}
                  className="font-normal"
                >
                  {job.lastOk === null ? "NEVER RUN" : job.lastOk ? "OK" : "FAILED"}
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="bg-surface space-y-3 rounded-xl border border-border p-4">
        <div>
          <h2 className="text-sm font-medium">Email delivery check</h2>
          <p className="text-xs text-muted-foreground">
            Sends a real message through the configured transport and shows the provider&apos;s
            actual answer. A test to an address outside a verified Resend domain will be rejected by
            Resend — the error is shown unchanged.
          </p>
        </div>
        <TestEmailForm defaultAddress={admin.email ?? ""} enabled={Boolean(env.RESEND_API_KEY)} />
      </section>

      <section className="bg-surface space-y-3 rounded-xl border border-border p-4">
        <div>
          <h2 className="text-sm font-medium">Telegram owner bot</h2>
          <p className="text-xs text-muted-foreground">
            The configured owner chat can run <code className="font-mono">/status</code>,{" "}
            <code className="font-mono">/stats</code>, <code className="font-mono">/messages</code>,{" "}
            <code className="font-mono">/activity</code> and{" "}
            <code className="font-mono">/help</code>. Replies are aggregates and links — no member
            emails or message bodies. The webhook refuses calls without the secret header, and new
            contact messages are forwarded to the same chat. A bot cannot start a conversation:
            press Start in Telegram once before the first alert.
          </p>
        </div>
        <TestTelegramForm
          configured={telegram.configured}
          webhookSecretConfigured={telegram.webhookSecretConfigured}
        />
      </section>

      <p className="text-xs text-muted-foreground">
        Public liveness probe:{" "}
        <a href="/api/health" className="text-primary underline">
          /api/health
        </a>{" "}
        (status booleans only, no auth, no internals). This page is the admin readiness view.
      </p>
    </div>
  );
}
