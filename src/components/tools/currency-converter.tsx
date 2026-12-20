"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/shared/currency-field";
import { FormulaNote, ResultRow, ValidationError } from "@/components/tools/calculator-shared";
import { convertCurrency, type CurrencyConverterOutcome } from "@/modules/tools/currency-converter";

const EMPTY = { amount: "1000", fromCurrency: "USD", toCurrency: "NGN", rate: "" };

export function CurrencyConverter() {
  const [form, setForm] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((p) => ({ ...p, [k]: v }));

  const outcome: CurrencyConverterOutcome | null = useMemo(() => {
    if (!submitted) return null;
    return convertCurrency({
      amount: Number(form.amount || "0"),
      fromCurrency: form.fromCurrency,
      toCurrency: form.toCurrency,
      rate: Number(form.rate || "0"),
    });
  }, [form, submitted]);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardContent className="space-y-4 p-6">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
            }}
          >
            <Field>
              <FieldLabel htmlFor="cc-amount">Amount</FieldLabel>
              <Input id="cc-amount" inputMode="decimal" value={form.amount} onChange={(e) => set("amount")(e.target.value)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <CurrencyField id="cc-from" name="fromCurrency" label="From currency" value={form.fromCurrency} onChange={set("fromCurrency")} />
              <CurrencyField id="cc-to" name="toCurrency" label="To currency" value={form.toCurrency} onChange={set("toCurrency")} />
            </div>
            <Field>
              <FieldLabel htmlFor="cc-rate">Rate (1 {form.fromCurrency || "FROM"} = ? {form.toCurrency || "TO"})</FieldLabel>
              <Input id="cc-rate" inputMode="decimal" value={form.rate} onChange={(e) => set("rate")(e.target.value)} placeholder="Enter the rate you want to use" />
              <p className="text-xs text-muted-foreground">You provide the rate. This tool does not fetch live market rates.</p>
            </Field>
            <div className="flex gap-2">
              <Button type="submit">Convert</Button>
              <Button type="button" variant="outline" onClick={() => { setForm(EMPTY); setSubmitted(false); }}>
                <RotateCcw className="size-3.5" aria-hidden="true" /> Reset
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <ValidationError message={outcome && !outcome.ok ? outcome.error : null} />
        {outcome && outcome.ok ? (
          <Card>
            <CardContent className="p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Result — estimate</h2>
              <dl className="mt-2">
                <ResultRow label="Input" value={`${outcome.result.amount.toLocaleString("en")} ${outcome.result.fromCurrency}`} />
                <ResultRow label="Rate used" value={`1 ${outcome.result.fromCurrency} = ${outcome.result.rate} ${outcome.result.toCurrency}`} />
                <ResultRow label="Converted amount" value={`${outcome.result.convertedAmount.toLocaleString("en")} ${outcome.result.toCurrency}`} emphasis />
                <ResultRow label="Inverse rate" value={`1 ${outcome.result.toCurrency} = ${outcome.result.inverseRate} ${outcome.result.fromCurrency}`} />
              </dl>
              <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {outcome.result.assumptions.map((a) => <li key={a}>{a}</li>)}
              </ul>
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">Enter an amount and the exchange rate you want to use. The result is calculated locally from your inputs.</CardContent></Card>
        )}
        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">Converted amount = amount × rate. No live rates are fetched; real quotes differ by spread, fees, and timing.</p>
        </FormulaNote>
      </div>
    </div>
  );
}
