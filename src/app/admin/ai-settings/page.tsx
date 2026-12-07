import Link from "next/link";
import { BookOpenCheck, Bot, Cpu } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getProviderStatus } from "@/lib/ai/provider";

/**
 * Read-only view of AI provider configuration. The tutor is live; provider
 * choice, models and limits are environment-driven today, so this page reports
 * the real state instead of promising a settings form that does not exist.
 */
export default function AdminAiSettingsPage() {
  const status = getProviderStatus();

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Settings"
        description="Provider configuration for the live AI tutor and journal analysis."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "AI Settings" }]}
      />
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Provider status</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>AI_PROVIDER:</span>
          <Badge variant="secondary">{status.provider ?? "not configured"}</Badge>
          <span className="ml-3">Credentials:</span>
          <Badge variant={status.configured ? "secondary" : "outline"}>
            {status.configured ? "usable" : status.apiKey === "missing" ? "key missing" : "missing"}
          </Badge>
          <span className="ml-3">Fallback:</span>
          <Badge variant="secondary">{status.fallback ?? "none"}</Badge>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Keys are read from server-only environment variables and never reach the client bundle.
          Provider, model, fallback and rate limits are set through those variables, so changes take
          effect on the next deploy. When no usable provider is configured the tutor reports that
          honestly instead of returning fabricated answers.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Tutor availability</h2>
            <Badge variant={status.configured ? "secondary" : "outline"} className="ml-auto">
              {status.configured ? "live" : "provider missing"}
            </Badge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Pro members can use the tutor from the dashboard. It analyses journals and study
            patterns only — it never predicts markets or suggests live trades.
          </p>
          <Button asChild size="sm" variant="outline" className="mt-3">
            <Link href="/admin/tutor">Manage tutor knowledge</Link>
          </Button>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Usage &amp; limits</h2>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Daily request and monthly token caps are enforced server-side from the environment
            configuration. Usage is recorded per user so the tutor cannot be used to run unmetered
            workloads.
          </p>
        </div>
      </div>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Cpu className="size-3.5" aria-hidden="true" />
        An in-app editor for these values is intentionally absent; provider, model and limits are
        deployment environment values read on the server.
      </p>
    </div>
  );
}
