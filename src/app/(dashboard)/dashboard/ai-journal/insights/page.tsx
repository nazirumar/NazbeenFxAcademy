import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { AiJournalGate } from "@/components/ai-journal/entitlement-gate";
import { DismissInsightButton, InsightActions } from "@/components/ai-journal/insight-actions";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { listInsights } from "@/modules/ai-journal/data";
import type { InsightEvidence } from "@/modules/ai-journal/insights";

/**
 * Insights — deterministic, evidence-labelled observations computed from the
 * user's journal (work without any AI provider). Optional AI narrative is
 * shown separately and marked as interpretation.
 */
export default async function AiInsightsPage() {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/insights");
  if (!(await canAccessAiJournal(user))) {
    return <AiJournalGate crumb="Insights" />;
  }
  const provider = getProviderStatus();
  const insights = await listInsights(user.id);
  const active = insights.filter((insight) => insight.status === "NEW");

  const strengthLabel = (strength: string) =>
    strength === "VERY_LIMITED" ? "Very limited evidence" : strength === "PRELIMINARY" ? "Preliminary pattern" : "More substantial recorded evidence";
  const strengthTone = (strength: string) =>
    strength === "VERY_LIMITED" ? "bg-warning/15 text-warning ring-1 ring-warning/30" : strength === "PRELIMINARY" ? "bg-secondary text-muted-foreground" : "bg-success/15 text-success ring-1 ring-success/30";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance insights"
        description="Deterministic observations from your journal records with transparent evidence-strength labels: fewer than 5 relevant trades = very limited, 5–19 = preliminary, 20+ = more substantial. Nothing is treated as statistical significance; correlation is never causation."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: "Insights" }]}
      />
      <AiJournalNav />

      <InsightActions disabledReason={null} />

      {active.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No active insights"
          description="Generate insights to compute evidence-based observations from your closed trades. The engine works entirely from your journal — an AI provider is only used for optional wording, never for the findings."
        />
      ) : (
        <div className="space-y-4">
          {active.map((insight) => {
            const evidence = insight.evidence as unknown as InsightEvidence;
            return (
              <Card key={insight.id}>
                <CardContent className="p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-foreground">{insight.title}</h2>
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${strengthTone(insight.evidenceStrength)}`}>
                          {strengthLabel(insight.evidenceStrength)}
                        </span>
                        <Badge variant="secondary">{evidence.periodLabel}</Badge>
                      </div>
                      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{insight.description}</p>
                    </div>
                    <DismissInsightButton insightId={insight.id} />
                  </div>

                  <div className="mt-4 rounded-lg border border-border bg-secondary/40 p-4 text-sm">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evidence</h3>
                    <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                      <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Metric</dt><dd className="text-right text-foreground">{evidence.metric}</dd></div>
                      <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Value</dt><dd className="text-right tabular-nums text-foreground">{evidence.value}</dd></div>
                      <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Relevant trades</dt><dd className="text-right tabular-nums text-foreground">{evidence.relevantTrades}</dd></div>
                      <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Filters</dt><dd className="text-right text-foreground">{Object.keys(evidence.filters ?? {}).length > 0 ? Object.entries(evidence.filters ?? {}).map(([key, value]) => `${key}: ${value}`).join(", ") : "none"}</dd></div>
                    </dl>
                    {evidence.comparison ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Comparison — {evidence.comparison.subject}: {evidence.comparison.subjectValue} vs {evidence.comparison.other}: {evidence.comparison.otherValue}
                      </p>
                    ) : null}
                    {evidence.limitations?.length ? (
                      <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                        {evidence.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
                      </ul>
                    ) : null}
                    {evidence.tradeRefs?.length ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Supporting records:{" "}
                        {evidence.tradeRefs.slice(0, 5).map((tradeId, index) => (
                          <span key={tradeId}>
                            {index > 0 ? ", " : ""}
                            <Link href={`/dashboard/journal/trades/${tradeId}`} className="text-primary underline-offset-4 hover:underline">trade {index + 1}</Link>
                          </span>
                        ))}
                        {" "}— your own records only.
                      </p>
                    ) : null}
                  </div>

                  {insight.narrative ? (
                    <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-primary">AI interpretation (provider wording — facts above are authoritative)</h3>
                      <div className="mt-2">
                        <SafeMarkdown content={insight.narrative} />
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
