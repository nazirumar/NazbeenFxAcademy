"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FormulaNote, ResultRow } from "@/components/tools/calculator-shared";
import {
  RISK_SENTIMENT_INDICATORS,
  calculateRiskSentiment,
  type IndicatorState,
  type RiskSentimentInput,
} from "@/modules/tools/risk-sentiment";

const DEFAULTS: RiskSentimentInput = {
  equities: "UNKNOWN",
  highYieldVsBonds: "UNKNOWN",
  usdSafeHaven: "UNKNOWN",
  yenSafeHaven: "UNKNOWN",
  gold: "UNKNOWN",
  volatility: "UNKNOWN",
  oilGrowth: "UNKNOWN",
  emergingMarkets: "UNKNOWN",
};

const OPTIONS: { value: IndicatorState; label: string }[] = [
  { value: "RISK_ON", label: "Risk-on" },
  { value: "NEUTRAL", label: "Neutral / mixed" },
  { value: "RISK_OFF", label: "Risk-off" },
  { value: "UNKNOWN", label: "Unknown / skip" },
];

export function RiskSentimentMeter() {
  const [form, setForm] = useState<RiskSentimentInput>(DEFAULTS);
  const result = useMemo(() => calculateRiskSentiment(form), [form]);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardContent className="space-y-4 p-6">
          <p className="text-sm text-muted-foreground">Select what you observe for each indicator. This tool scores your selections; it does not fetch live market sentiment.</p>
          <div className="space-y-4">
            {RISK_SENTIMENT_INDICATORS.map((indicator) => (
              <fieldset key={indicator.key} className="rounded-lg border border-border p-3">
                <legend className="px-1 text-sm font-medium text-foreground">{indicator.label}</legend>
                <p className="mb-2 text-xs text-muted-foreground">{indicator.description}</p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {OPTIONS.map((opt) => (
                    <label key={opt.value} className="inline-flex items-center gap-1.5">
                      <input
                        type="radio"
                        name={indicator.key}
                        checked={form[indicator.key] === opt.value}
                        onChange={() => setForm((prev) => ({ ...prev, [indicator.key]: opt.value }))}
                        className="size-4 accent-primary"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Risk-on: {indicator.riskOnMeaning}. Risk-off: {indicator.riskOffMeaning}.
                </p>
              </fieldset>
            ))}
          </div>
          <Button type="button" variant="outline" onClick={() => setForm(DEFAULTS)}><RotateCcw className="size-3.5" aria-hidden="true" /> Reset</Button>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardContent className="p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Checklist result</h2>
            <dl className="mt-2">
              <ResultRow label="Score (-100 risk-off to +100 risk-on)" value={String(result.score)} emphasis />
              <ResultRow label="Label" value={result.label.replaceAll("_", " ")} />
              <ResultRow label="Known indicators" value={`${result.knownCount} / ${result.totalCount}`} />
              <ResultRow label="Risk-on / Neutral / Risk-off / Unknown" value={`${result.riskOnCount} / ${result.neutralCount} / ${result.riskOffCount} / ${result.unknownCount}`} />
            </dl>
            <p className="mt-3 text-sm text-foreground">{result.summary}</p>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              {result.assumptions.map((a) => <li key={a}>{a}</li>)}
            </ul>
          </CardContent>
        </Card>
        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">Score = (risk-on count − risk-off count) / known inputs × 100. Neutral = 0, unknown inputs excluded. This summarizes your inputs only.</p>
        </FormulaNote>
      </div>
    </div>
  );
}
