import Link from "next/link";
import { ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { AiJournalGate } from "@/components/ai-journal/entitlement-gate";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { completeChat } from "@/lib/ai/provider";
import { buildAnalysisMessages } from "@/modules/ai-journal/prompt";
import { loadAnalyticsRows, loadMistakeRows, listRules, getOwnedAccount } from "@/modules/journal/data";
import { computePerformanceMetrics } from "@/modules/journal/analytics";
import { mistakeFrequencies, mistakesByMonth, mistakesByStrategy, disciplineTrend, ruleAdherence } from "@/modules/journal/reports";
import { getPreferences } from "@/modules/journal/actions";

/**
 * Discipline coach — deterministic behavioural analysis from the user's own
 * records (mistake labels, ratings, rules, results). Supportive and
 * non-judgmental; never a diagnosis. The AI (when configured) only rewords
 * the deterministic findings.
 */
export default async function AiDisciplinePage() {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/discipline");
  if (!(await canAccessAiJournal(user))) {
    return <AiJournalGate crumb="Discipline" />;
  }
  const provider = getProviderStatus();
  const preferences = await getPreferences(user.id);
  const timezone = preferences.timezone || "UTC";
  const rows = await loadAnalyticsRows(user.id, {});
  const mistakes = await loadMistakeRows(user.id, {});
  const rules = await listRules(user.id);

  const metrics = computePerformanceMetrics(rows, null);
  const frequencies = mistakeFrequencies(mistakes);
  const byMonth = mistakesByMonth(mistakes);
  const byStrategy = mistakesByStrategy(mistakes, new Map());
  const trend = disciplineTrend(rows, new Map());

  const numericRules = rules
    .map((rule) => {
      if (rule.ruleType === "MAX_TRADES_PER_DAY") {
        const limit = Number(rule.value);
        if (Number.isFinite(limit) && limit > 0) return { ruleType: "MAX_TRADES_PER_DAY" as const, limit };
      }
      return null;
    })
    .filter((rule): rule is { ruleType: "MAX_TRADES_PER_DAY"; limit: number } => rule !== null);
  const adherence = ruleAdherence(numericRules, rows, timezone);

  // Optional AI wording over the deterministic findings only.
  let narrative: string | null = null;
  let narrativeProvider: string | null = null;
  if (provider.configured && (frequencies.length > 0 || trend.length > 0)) {
    const outcome = await completeChat(
      buildAnalysisMessages(
        {
          topMistakes: frequencies.slice(0, 5),
          byMonth: byMonth.slice(0, 6),
          disciplineTrend: trend.slice(0, 6),
          ruleAdherence: adherence,
          closedTrades: metrics.closedTrades,
        },
        "Write a short supportive discipline summary (4-6 sentences): recurring recorded behaviours, what the student is already doing well, and one gentle focus suggestion. Non-judgmental; no diagnoses; facts from the data only; mark interpretation.",
      ),
    );
    if (outcome.ok) {
      narrative = outcome.content.slice(0, 3000);
      narrativeProvider = `${outcome.provider}/${outcome.model}`;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discipline coach"
        description="Behavioural tracking from YOUR records — mistake labels, discipline ratings, personal rules and results. Supportive and educational; never a psychological judgment or a diagnosis."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: "Discipline" }]}
      />
      <AiJournalNav />

      {metrics.totalTrades === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No recorded trades yet"
          description="Discipline analysis needs journaled trades with mistakes and ratings recorded. Everything here comes from your own entries — nothing is inferred from thin air."
          action={<Button asChild><Link href="/dashboard/journal/trades/new">Record a trade</Link></Button>}
        />
      ) : (
        <>
          {narrative ? (
            <Card>
              <CardContent className="p-6">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <Sparkles className="size-4" aria-hidden="true" /> Coach summary {narrativeProvider ? `(${narrativeProvider})` : ""}
                </h2>
                <div className="mt-2">
                  <SafeMarkdown content={narrative} />
                </div>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Most frequent recorded mistakes</h2>
                {frequencies.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">No mistakes recorded yet — recording them is how patterns become visible.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {frequencies.slice(0, 8).map((mistake) => (
                      <li key={mistake.label} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-foreground">{mistake.label}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {mistake.count}× {mistake.averageDiscipline ? `· discipline ${mistake.averageDiscipline}/10` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Mistakes by month</h2>
                {byMonth.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">No dated mistake records yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {byMonth.map((entry) => (
                      <li key={entry.month} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">{entry.month}</span>
                        <Badge variant="secondary">{entry.count}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
                <h2 className="mt-5 text-sm font-semibold text-foreground">Mistakes by strategy</h2>
                <ul className="mt-3 space-y-2">
                  {byStrategy.map((entry) => (
                    <li key={entry.key} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-foreground">{entry.label}</span>
                      <Badge variant="secondary">{entry.count}</Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Discipline rating trend (self-assessed, 1–10)</h2>
                {trend.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">No rated trades yet — rate discipline 1–10 when journaling to build this trend.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {trend.map((point) => (
                      <li key={point.month} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">{point.month}</span>
                        <span className="tabular-nums text-foreground">
                          {point.averageRating ?? "—"}/10 <span className="text-muted-foreground">· {point.trades} trade(s)</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <h2 className="text-sm font-semibold text-foreground">Personal rule adherence</h2>
                <p className="mt-1 text-xs text-muted-foreground">Tracking preferences from your journal settings — educational, never broker-enforced.</p>
                {adherence.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">No numeric rules configured yet (max trades per day, daily loss limit).</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {adherence.map((check) => (
                      <li key={check.ruleType} className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-foreground">{check.label}</span>
                        <span className={`tabular-nums ${check.breaches > 0 ? "text-warning" : "text-success"}`}>{check.detail}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <p className="text-xs text-muted-foreground">
            These observations are correlations in your own records — not causes, and not statements about you as a person. If trading stress affects you beyond journaling, talk to people you trust or a qualified professional.
          </p>
        </>
      )}
    </div>
  );
}
