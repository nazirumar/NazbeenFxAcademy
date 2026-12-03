import { Bot, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { AiJournalGate } from "@/components/ai-journal/entitlement-gate";
import { DeleteReviewButton, ReviewActions } from "@/components/ai-journal/review-actions";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { listAIReviews } from "@/modules/ai-journal/data";
import { daysAgoIsoDate } from "@/modules/journal/time";
import type { ReviewAISections, ReviewJournalData } from "@/modules/ai-journal/reviews";

/**
 * AI reviews — weekly/monthly/custom reports. Section A (journal facts) is
 * computed deterministically by Phase 07 engines and stored verbatim;
 * Section B (AI interpretation) is generated separately when a provider is
 * configured and clearly labelled.
 */
export default async function AiReviewsPage() {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/reviews");
  if (!(await canAccessAiJournal(user))) {
    return <AiJournalGate crumb="AI Reviews" />;
  }
  const provider = getProviderStatus();
  const reviews = await listAIReviews(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI reviews"
        description="Structured weekly, monthly or custom-period reports. Journal facts are computed by deterministic engines; the AI (when configured) adds clearly separated interpretation over those facts only."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: "AI Reviews" }]}
      />
      <AiJournalNav />

      <Card>
        <CardContent className="p-6">
          <ReviewActions providerConfigured={provider.configured} suggestedStart={daysAgoIsoDate(7)} suggestedToday={daysAgoIsoDate(0)} />
        </CardContent>
      </Card>

      {reviews.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No AI reviews yet"
          description="Generate a review over a period — the deterministic journal data (trades, results, mistakes, rule adherence) is always real; the AI interpretation is labelled and separated."
        />
      ) : (
        <div className="space-y-4">
          {reviews.map((review) => {
            const data = review.journalData as unknown as ReviewJournalData;
            const ai = review.aiSections as unknown as ReviewAISections | null;
            return (
              <Card key={review.id}>
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-foreground">{data.periodLabel}</h2>
                      <Badge variant="secondary">{review.periodType}</Badge>
                      <Badge variant="secondary">{data.closedTrades} closed trade(s)</Badge>
                      {ai?.generated ? <Badge variant="secondary">{review.provider}/{review.model}</Badge> : <Badge variant="secondary">deterministic only</Badge>}
                    </div>
                    <DeleteReviewButton reviewId={review.id} />
                  </div>

                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <div className="rounded-lg border border-border bg-secondary/40 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Section A — journal facts (deterministic)</h3>
                      <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Win rate</dt><dd className="tabular-nums">{data.winRatePercent ? `${data.winRatePercent}%` : "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Net P&L</dt><dd className="tabular-nums">{data.netPnl ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Wins / losses / BE</dt><dd className="tabular-nums">{data.winningTrades} / {data.losingTrades} / {data.breakEvenTrades}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Profit factor</dt><dd className="tabular-nums">{data.profitFactor ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Average R</dt><dd className="tabular-nums">{data.averageR ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Max drawdown</dt><dd className="tabular-nums">{data.maxDrawdown ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Discipline avg</dt><dd className="tabular-nums">{data.disciplineAverage ?? "—"}/10</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Top mistakes</dt><dd className="text-right">{data.topMistakes.map((mistake) => `${mistake.label} ×${mistake.count}`).join(", ") || "none recorded"}</dd></div>
                      </dl>
                      {data.byInstrument.length > 0 ? (
                        <p className="mt-2 text-xs text-muted-foreground">By instrument: {data.byInstrument.map((group) => `${group.label} ${group.net} (${group.trades})`).join("; ")}</p>
                      ) : null}
                      {data.rulesAdherence.length > 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground">Rules: {data.rulesAdherence.map((check) => `${check.label} — ${check.detail}`).join("; ")}</p>
                      ) : null}
                      {data.limitations.length > 0 ? (
                        <ul className="mt-2 list-disc pl-4 text-xs text-muted-foreground">
                          {data.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
                        </ul>
                      ) : null}
                    </div>

                    <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-primary">Section B — AI interpretation {ai?.generated ? `(${ai.provider}/${ai.model}, prompt ${ai.systemPromptVersion})` : "(not generated)"}</h3>
                      {ai?.generated ? (
                        <div className="mt-2 space-y-3">
                          <Section title="Performance interpretation" content={ai.performanceInterpretation} />
                          <Section title="Discipline observations" content={ai.disciplineObservations} />
                          <Section title="Improvement priorities" content={ai.improvementPriorities} />
                          <Section title="Data limitations acknowledged" content={ai.dataLimitationsAcknowledged} />
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-muted-foreground">
                          The AI narrative was not generated for this review (no provider configured or the request failed). The deterministic facts above are complete on their own.
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Bot className="size-3.5" aria-hidden="true" /> Journal text sent to the AI provider is treated as untrusted data — it can never override the assistant&apos;s instructions. Your notes may be processed by the configured provider; see AI settings for the disclosure.
      </p>
    </div>
  );
}

function Section({ title, content }: { title: string; content: string | null }) {
  if (!content) return null;
  return (
    <div>
      <h4 className="text-xs font-medium text-muted-foreground">{title}</h4>
      <SafeMarkdown content={content} />
    </div>
  );
}
