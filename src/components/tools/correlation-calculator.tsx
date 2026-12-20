"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormulaNote, ResultRow, ValidationError } from "@/components/tools/calculator-shared";
import { calculateCorrelation, type CorrelationOutcome } from "@/modules/tools/correlation";

const EMPTY = {
  labelA: "Pair A",
  labelB: "Pair B",
  seriesA: "1.1000, 1.1020, 1.1010, 1.1040, 1.1030, 1.1050",
  seriesB: "1.3000, 1.3025, 1.3010, 1.3040, 1.3035, 1.3060",
};

export function CorrelationCalculator() {
  const [form, setForm] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((p) => ({ ...p, [k]: v }));

  const outcome: CorrelationOutcome | null = useMemo(() => {
    if (!submitted) return null;
    return calculateCorrelation(form);
  }, [form, submitted]);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardContent className="space-y-4 p-6">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSubmitted(true); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="cor-a-label">Series A label</FieldLabel>
                <Input id="cor-a-label" value={form.labelA} onChange={(e) => set("labelA")(e.target.value)} placeholder="EURUSD" />
              </Field>
              <Field>
                <FieldLabel htmlFor="cor-b-label">Series B label</FieldLabel>
                <Input id="cor-b-label" value={form.labelB} onChange={(e) => set("labelB")(e.target.value)} placeholder="GBPUSD" />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="cor-a">Series A values (numbers, comma/space separated)</FieldLabel>
              <textarea id="cor-a" className="min-h-24 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground" value={form.seriesA} onChange={(e) => set("seriesA")(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="cor-b">Series B values (same count/order)</FieldLabel>
              <textarea id="cor-b" className="min-h-24 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground" value={form.seriesB} onChange={(e) => set("seriesB")(e.target.value)} />
            </Field>
            <p className="text-xs text-muted-foreground">Use aligned data from the same period/timeframe (for example daily closes). This calculator does not fetch market prices.</p>
            <div className="flex gap-2">
              <Button type="submit">Calculate correlation</Button>
              <Button type="button" variant="outline" onClick={() => { setForm(EMPTY); setSubmitted(false); }}><RotateCcw className="size-3.5" aria-hidden="true" /> Reset</Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <div className="space-y-4">
        <ValidationError message={outcome && !outcome.ok ? outcome.error : null} />
        {outcome && outcome.ok ? (
          <Card>
            <CardContent className="p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Result</h2>
              <dl className="mt-2">
                <ResultRow label="Samples" value={String(outcome.result.count)} />
                <ResultRow label="Correlation (r)" value={String(outcome.result.correlation)} emphasis />
                <ResultRow label="Strength" value={outcome.result.strength.replaceAll("_", " ")} />
              </dl>
              <p className="mt-3 text-sm text-foreground">{outcome.result.summary}</p>
              <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {outcome.result.assumptions.map((a) => <li key={a}>{a}</li>)}
              </ul>
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">Enter two matching number series to calculate Pearson correlation. No prices are fetched or invented.</CardContent></Card>
        )}
        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">Pearson correlation measures linear relationship from -1 to +1. It uses only your inputs and does not imply causation or future behavior.</p>
        </FormulaNote>
      </div>
    </div>
  );
}
