"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormulaNote, ResultRow, ValidationError } from "@/components/tools/calculator-shared";
import { calculatePivotPoints, type PivotPointOutcome } from "@/modules/tools/pivot-points";

const EMPTY = { high: "", low: "", close: "" };

export function PivotPointCalculator() {
  const [form, setForm] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((p) => ({ ...p, [k]: v }));

  const outcome: PivotPointOutcome | null = useMemo(() => {
    if (!submitted) return null;
    return calculatePivotPoints({ high: Number(form.high || "0"), low: Number(form.low || "0"), close: Number(form.close || "0") });
  }, [form, submitted]);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardContent className="space-y-4 p-6">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSubmitted(true); }}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="pp-high">Prior high</FieldLabel>
                <Input id="pp-high" inputMode="decimal" value={form.high} onChange={(e) => set("high")(e.target.value)} placeholder="1.0900" />
              </Field>
              <Field>
                <FieldLabel htmlFor="pp-low">Prior low</FieldLabel>
                <Input id="pp-low" inputMode="decimal" value={form.low} onChange={(e) => set("low")(e.target.value)} placeholder="1.0800" />
              </Field>
              <Field>
                <FieldLabel htmlFor="pp-close">Prior close</FieldLabel>
                <Input id="pp-close" inputMode="decimal" value={form.close} onChange={(e) => set("close")(e.target.value)} placeholder="1.0850" />
              </Field>
            </div>
            <p className="text-xs text-muted-foreground">Use the previous period&apos;s high, low, and close (for example prior day/session). Values are not fetched.</p>
            <div className="flex gap-2">
              <Button type="submit">Calculate pivots</Button>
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
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Classic pivot levels</h2>
              <dl className="mt-2">
                <ResultRow label="Resistance 3 (R3)" value={String(outcome.result.r3)} />
                <ResultRow label="Resistance 2 (R2)" value={String(outcome.result.r2)} />
                <ResultRow label="Resistance 1 (R1)" value={String(outcome.result.r1)} />
                <ResultRow label="Pivot (P)" value={String(outcome.result.pivot)} emphasis />
                <ResultRow label="Support 1 (S1)" value={String(outcome.result.s1)} />
                <ResultRow label="Support 2 (S2)" value={String(outcome.result.s2)} />
                <ResultRow label="Support 3 (S3)" value={String(outcome.result.s3)} />
                <ResultRow label="Range (H − L)" value={String(outcome.result.range)} />
              </dl>
              <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {outcome.result.assumptions.map((a) => <li key={a}>{a}</li>)}
              </ul>
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">Enter prior period high, low, and close to calculate classic pivot, support, and resistance levels.</CardContent></Card>
        )}
        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">Classic floor pivots: P = (H + L + C) / 3. R1 = 2P − L, S1 = 2P − H, R2 = P + (H−L), S2 = P − (H−L), R3 = H + 2(P−L), S3 = L − 2(H−P). Reference levels only.</p>
        </FormulaNote>
      </div>
    </div>
  );
}
