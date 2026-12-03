"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  compactForm,
  FormulaNote,
  PresetControls,
  ResultRow,
  ValidationError,
  usePresets,
} from "@/components/tools/calculator-shared";
import { calculatePipValue, pipCalculatorInputSchema, type PipCalculatorInput, type PipCalculatorOutcome } from "@/modules/tools/pip-calculator";
import { INSTRUMENT_SPECS, CUSTOM_SYMBOL } from "@/modules/tools/instruments";

const SYMBOL_OPTIONS = [...INSTRUMENT_SPECS.map((spec) => spec.symbol), CUSTOM_SYMBOL];
const CURRENCIES = ["USD", "NGN", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "ZAR", "KES", "GHS"] as const;

interface FormState {
  symbol: string;
  accountCurrency: string;
  lots: string;
  tradeDirection: "BUY" | "SELL";
  entryPrice: string;
  exitPrice: string;
  contractSize: string;
  pipSize: string;
  tickSize: string;
  pipValueOverride: string;
  rate: string;
}

const EMPTY: FormState = {
  symbol: "EURUSD",
  accountCurrency: "USD",
  lots: "1",
  tradeDirection: "BUY",
  entryPrice: "",
  exitPrice: "",
  contractSize: "",
  pipSize: "",
  tickSize: "",
  pipValueOverride: "",
  rate: "",
};

function quoteCurrencyOf(symbol: string): string {
  const spec = INSTRUMENT_SPECS.find((item) => item.symbol === symbol.toUpperCase());
  return spec?.quoteCurrency ?? "USD";
}

function toEngineInput(form: FormState): PipCalculatorInput {
  return {
    symbol: form.symbol,
    accountCurrency: form.accountCurrency as PipCalculatorInput["accountCurrency"],
    lots: Number(form.lots || "0"),
    tradeDirection: form.tradeDirection,
    entryPrice: Number(form.entryPrice || "0"),
    exitPrice: form.exitPrice !== "" ? Number(form.exitPrice) : undefined,
    contractSize: form.contractSize !== "" ? Number(form.contractSize) : undefined,
    pipSize: form.pipSize !== "" ? Number(form.pipSize) : undefined,
    tickSize: form.tickSize !== "" ? Number(form.tickSize) : undefined,
    pipValueOverride: form.pipValueOverride !== "" ? Number(form.pipValueOverride) : undefined,
    conversionRates: form.rate !== "" ? { [quoteCurrencyOf(form.symbol)]: Number(form.rate) } : undefined,
  };
}

const selectClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

/**
 * Pip & lot calculator — pip/point/tick semantics per instrument come from the
 * central specification registry; nothing assumes a 100,000 contract or a
 * universal pip size.
 */
export function PipCalculator({ authenticated }: { authenticated: boolean }) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const { presets, save, remove } = usePresets("PIP_CALCULATOR", authenticated);

  const set = (key: keyof FormState) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const outcome: PipCalculatorOutcome | null = useMemo(() => {
    if (!submitted) return null;
    return calculatePipValue(toEngineInput(form));
  }, [form, submitted]);

  const clientIssues = useMemo(() => {
    const parsed = pipCalculatorInputSchema.safeParse(toEngineInput(form));
    return parsed.success ? null : (parsed.error.issues[0]?.message ?? null);
  }, [form]);

  const hasRequiredInputs = form.lots !== "" && form.entryPrice !== "";

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardContent className="space-y-4 p-6">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setSubmitted(true);
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pc-symbol">Instrument</FieldLabel>
                <select id="pc-symbol" className={selectClass} value={form.symbol} onChange={(event) => set("symbol")(event.target.value)}>
                  {SYMBOL_OPTIONS.map((symbol) => (
                    <option key={symbol} value={symbol}>
                      {symbol === CUSTOM_SYMBOL ? "Custom (supply specs)" : symbol}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="pc-currency">Account currency</FieldLabel>
                <select id="pc-currency" className={selectClass} value={form.accountCurrency} onChange={(event) => set("accountCurrency")(event.target.value)}>
                  {CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>{currency}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="pc-lots">Lot size</FieldLabel>
                <Input id="pc-lots" inputMode="decimal" value={form.lots} onChange={(event) => set("lots")(event.target.value)} />
                <FieldError>{clientIssues && form.lots === "" ? "Lot size is required." : null}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="pc-direction">Direction</FieldLabel>
                <select
                  id="pc-direction"
                  className={selectClass}
                  value={form.tradeDirection}
                  onChange={(event) => set("tradeDirection")(event.target.value as "BUY" | "SELL")}
                >
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="pc-entry">Entry price</FieldLabel>
                <Input id="pc-entry" inputMode="decimal" value={form.entryPrice} onChange={(event) => set("entryPrice")(event.target.value)} placeholder="1.0850" />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="pc-exit">Exit price (optional — for P/L estimate)</FieldLabel>
              <Input id="pc-exit" inputMode="decimal" value={form.exitPrice} onChange={(event) => set("exitPrice")(event.target.value)} placeholder="1.0900" />
              <FieldError />
            </Field>

            <details className="rounded-lg border border-border px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">Specification overrides &amp; conversion</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pc-contract">Contract size (override)</FieldLabel>
                  <Input id="pc-contract" inputMode="decimal" value={form.contractSize} onChange={(event) => set("contractSize")(event.target.value)} placeholder="100000" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pc-pip">Pip size (override)</FieldLabel>
                  <Input id="pc-pip" inputMode="decimal" value={form.pipSize} onChange={(event) => set("pipSize")(event.target.value)} placeholder="0.0001" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pc-tick">Tick size (override)</FieldLabel>
                  <Input id="pc-tick" inputMode="decimal" value={form.tickSize} onChange={(event) => set("tickSize")(event.target.value)} placeholder="0.00001" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pc-override">Pip value override ({form.accountCurrency}/lot)</FieldLabel>
                  <Input id="pc-override" inputMode="decimal" value={form.pipValueOverride} onChange={(event) => set("pipValueOverride")(event.target.value)} placeholder="10" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pc-rate">{quoteCurrencyOf(form.symbol)}→{form.accountCurrency} rate</FieldLabel>
                  <Input id="pc-rate" inputMode="decimal" value={form.rate} onChange={(event) => set("rate")(event.target.value)} placeholder="1" />
                </Field>
              </div>
            </details>

            <div className="flex gap-2">
              <Button type="submit">Calculate pip values</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setForm(EMPTY);
                  setSubmitted(false);
                }}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" /> Reset
              </Button>
            </div>
          </form>

          <PresetControls
            presets={presets}
            authenticated={authenticated}
            saveEnabled={submitted && hasRequiredInputs}
            onSave={(name) => void save(name, compactForm(form as unknown as Record<string, unknown>))}
            onDelete={(id) => void remove(id)}
            onApply={(settings) =>
              setForm((prev) => ({
                ...prev,
                ...Object.fromEntries(
                  Object.entries(settings)
                    .filter(([key]) => key in prev)
                    .map(([key, value]) => [key, value === null || value === undefined ? "" : String(value)]),
                ),
              }))
            }
          />
        </CardContent>
      </Card>

      <div className="space-y-4">
        <ValidationError message={outcome && !outcome.ok ? outcome.error : null} />
        {outcome && outcome.ok ? (
          <Card>
            <CardContent className="p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Result — estimate</h2>
              <dl className="mt-2">
                <ResultRow label="Pip size" value={outcome.result.pipSize.toString()} />
                <ResultRow label="Tick size" value={outcome.result.tickSize.toString()} />
                <ResultRow label="Ticks per pip" value={outcome.result.ticksPerPip.toString()} />
                <ResultRow label="Contract size (1 lot)" value={outcome.result.contractSize.toLocaleString("en")} />
                <ResultRow label="Position size (units)" value={outcome.result.units.toLocaleString("en")} />
                <ResultRow label={`Pip value / standard lot (${form.accountCurrency})`} value={outcome.result.pipValuePerStandardLotAccount.toLocaleString("en")} emphasis />
                <ResultRow label={`Pip value for ${outcome.result.lots} lots`} value={outcome.result.pipValueForLots.toLocaleString("en")} emphasis />
                {outcome.result.pipDistance !== null ? (
                  <ResultRow label="Pip distance" value={outcome.result.pipDistance.toString()} />
                ) : null}
                {outcome.result.estimatedProfitLoss !== null ? (
                  <ResultRow
                    label={`Estimated P/L (${form.accountCurrency})`}
                    value={`${outcome.result.estimatedProfitLoss > 0 ? "+" : ""}${outcome.result.estimatedProfitLoss.toLocaleString("en")}`}
                  />
                ) : null}
              </dl>
              <ul className="mt-4 space-y-2">
                {outcome.result.assumptions.map((assumption) => (
                  <li key={assumption} className="flex items-start gap-2 text-xs text-muted-foreground">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warning" aria-hidden="true" />
                    {assumption}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-6 text-sm text-muted-foreground">
              Enter a lot size and entry price. Pip values appear for the instrument&apos;s reference specification —
              override anything your broker defines differently.
            </CardContent>
          </Card>
        )}

        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">
            Pip value per standard lot = contract size × pip size, in the quote currency — converted to your account
            currency with your rate (or use the direct pip-value override). Pip distance = |exit − entry| ÷ pip size;
            estimated P/L = signed pip distance × pip value × lots.
          </p>
        </FormulaNote>
      </div>
    </div>
  );
}
