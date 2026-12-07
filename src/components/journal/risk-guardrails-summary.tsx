import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleHelp, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatMinor } from "@/modules/journal/trade-calculations";
import type { DailyRiskSnapshot } from "@/modules/journal/risk-guardrails";

const LEVEL_META: Record<
  DailyRiskSnapshot["level"],
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  ok: { label: "Within your rules", className: "text-success", icon: CheckCircle2 },
  warning: { label: "At your limit", className: "text-warning", icon: AlertTriangle },
  breached: { label: "Rule breached", className: "text-destructive", icon: AlertTriangle },
  unknown: { label: "Not tested yet", className: "text-muted-foreground", icon: CircleHelp },
  "no-rules": { label: "No rules configured", className: "text-muted-foreground", icon: ShieldCheck },
};

const CHECK_STYLES = {
  ok: { icon: CheckCircle2, className: "text-success" },
  warning: { icon: AlertTriangle, className: "text-warning" },
  breached: { icon: AlertTriangle, className: "text-destructive" },
  unknown: { icon: CircleHelp, className: "text-muted-foreground" },
} as const;

/**
 * Today's guardrail state for the journal dashboard. Server-rendered from the
 * student's own rules and records — never an estimate, never a judgment.
 */
export function RiskGuardrailsSummary({ snapshot }: { snapshot: DailyRiskSnapshot }) {
  const meta = LEVEL_META[snapshot.level];
  const LevelIcon = meta.icon;

  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
              Today&apos;s risk guardrails
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Education-only personal rules. Day boundary: {snapshot.timezone} · {snapshot.dayKey}.
            </p>
          </div>
          <Badge variant="outline" className={`gap-1 ${meta.className}`}>
            <LevelIcon className="size-3" aria-hidden="true" />
            {meta.label}
          </Badge>
        </div>

        {snapshot.checks.length === 0 ? (
          <div className="mt-4 rounded-lg border border-border bg-muted/40 px-4 py-3">
            <p className="text-sm text-foreground">
              You have no daily risk rules yet. Set a maximum risk per trade, a daily loss limit and a
              maximum number of trades to get honest warnings while you journal.
            </p>
            <Button asChild size="sm" variant="outline" className="mt-3">
              <Link href="/dashboard/journal/settings">Configure risk rules</Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className="mt-4 space-y-2">
              {snapshot.checks.map((check) => {
                const style = CHECK_STYLES[check.level];
                const Icon = style.icon;
                return (
                  <li key={check.id} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2">
                    <Icon className={`mt-0.5 size-4 shrink-0 ${style.className}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{check.label}</p>
                      <p className="text-xs text-muted-foreground">{check.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              {snapshot.currency !== null && snapshot.netPnlTodayMinor !== null ? (
                <span className="text-muted-foreground">
                  Closed today:{" "}
                  <span className="tabular-nums text-foreground">
                    {formatMinor(snapshot.netPnlTodayMinor, snapshot.currency)} {snapshot.currency}
                  </span>
                </span>
              ) : null}
              <Link
                href="/dashboard/journal/settings"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Edit risk rules
              </Link>
              <Link
                href="/dashboard/journal/trades/new"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Record a trade
              </Link>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
