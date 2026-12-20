"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormulaNote, ResultRow, ValidationError } from "@/components/tools/calculator-shared";
import { calculateGainLoss, type GainLossOutcome } from "@/modules/tools/gain-loss";

const EMPTY = { startingValue: "1000", endingValue: "1100" };

export function GainLossCalculator() {
  const [form, setForm] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((p) => ({ ...p, [k]: v }));

  const outcome: GainLossOutcome | null = useMemo(() => {
    if (!submitted) return null;
    return calculateGainLoss({ startingValue: Number(form.startingValue || "0"), endingValue: Number(form.endingValue || "0") });
  }, [form, submitted]);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardContent className="space-y-4 p-6">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSubmitted(true); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="gl-start">Starting value</FieldLabel>
                <Input id="gl-start" inputMode="decimal" value={form.startingValue} onChange={(e) => set("startingValue")(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="gl-end">Ending value</FieldLabel>
                <Input id="gl-end" inputMode="decimal" value={form.endingValue} onChange={(e) => set("endingValue")(e.target.value)} />
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="submit">Calculate</Button>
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
                <ResultRow label="Starting value" value={outcome.result.startingValue.toLocaleString("en")} />
                <ResultRow label="Ending value" value={outcome.result.endingValue.toLocaleString("en")} />
                <ResultRow label="Difference" value={`${outcome.result.difference > 0 ? "+" : ""}${outcome.result.difference.toLocaleString("en")}`} />
                <ResultRow label="Percentage change" value={`${outcome.result.percentChange > 0 ? "+" : ""}${outcome.result.percentChange}%`} emphasis />
                <ResultRow label="Outcome" value={outcome.result.outcome} />
              </dl>
              <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {outcome.result.assumptions.map((a) => <li key={a}>{a}</li>)}
              </ul>
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">Enter starting and ending values to calculate percentage gain or loss.</CardContent></Card>
        )}
        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">Percentage change = ((ending − starting) / starting) × 100. This is arithmetic only; it does not include fees, funding, or taxes.</p>
        </FormulaNote>
      </div>
    </div>
  );
}
