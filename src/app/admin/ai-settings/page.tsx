import { Cpu } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";

export default function AdminAiSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Settings"
        description="Provider configuration for the future AI tutor and journal analysis."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "AI Settings" }]}
      />
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Provider status</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>AI_PROVIDER:</span>
          <Badge variant="secondary">
            {process.env.AI_PROVIDER ? "configured via environment" : "not configured"}
          </Badge>
          <span className="ml-3">AI_API_KEY:</span>
          <Badge variant="secondary">
            {process.env.AI_API_KEY ? "present (value hidden)" : "not configured"}
          </Badge>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Keys are read from server-only environment variables and are never exposed to the client
          bundle. A settings UI with model choice, rate limits and spend caps ships with the AI
          phase.
        </p>
      </div>
      <EmptyState
        icon={Cpu}
        title="AI features are not live yet"
        description="The tutor will only analyze journals and study patterns — the settings UI, provider adapter and usage limits are built in Phase 06."
        note="Phase 06 of the roadmap."
      />
    </div>
  );
}
