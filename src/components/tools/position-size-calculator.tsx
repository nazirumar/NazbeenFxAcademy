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
import {
  calculatePositionSize,
  type PositionSizeInput,
  type PositionSizeOutcome,
} from "@/modules/tools/position-size";
import { INSTRUMENT_SPECS, CUSTOM_SYMBOL } from "@/modules/tools/instruments";

const SYMBOL_OPTIONS = [...INSTRUMENT_SPECS.map((spec) => spec.symbol), CUSTOM_SYMBOL];
const CURRENCIES = ["USD", "NGN", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "ZAR", "KES", "GHS"] as const;

interface FormState {
  symbol: string;
  accountCurrency: string;
  accountBalance: string;
  riskMode: "PERCENT" | "FIXED";
  riskPercent: string;
  riskAmount: string;
  tradeDirection: "BUY" | "SELL";
  entryPrice: string;
  stopLossPrice: string;
  contractSize: string;
  pipSize: string;
  rate: string;
}

const EMPTY: FormState = {
  symbol: "EURUSD",
  accountCurrency: "USD",
  accountBalance: "",
  riskMode: "PERCENT",
  riskPercent: "1",
  riskAmount: "",
  tradeDirection: "BUY",
  entryPrice: "",
  stopLossPrice: "",
  contractSize: "",
  pipSize: "",
  rate: "",
};

function quoteCurrencyOf(symbol: string): string {
  const spec = INSTRUMENT_SPECS.find((item) => item.symbol === symbol.toUpperCase());
  return spec?.quoteCurrency ?? "USD";
}

function toEngineInput(form: FormState): PositionSizeInput {
  return {
    symbol: form.symbol,
    accountCurrency: form.accountCurrency as PositionSizeInput["accountCurrency"],
    accountBalance: Number(form.accountBalance || "0"),
    riskMode: form.riskMode,
    riskPercent: form.riskPercent !== "" ? Number(form.riskPercent) : undefined,
    riskAmount: form.riskAmount !== "" ? Number(form.riskAmount) : undefined,
    tradeDirection: form.tradeDirection,
    entryPrice: Number(form.entryPrice || "0"),
    stopLossPrice: Number(form.stopLossPrice || "0"),
    contractSize: form.contractSize !== "" ? Number(form.contractSize) : undefined,
    pipSize: form.pipSize !== "" ? Number(form.pipSize) : undefined,
    conversionRates: form.rate !== "" ? { [quoteCurrencyOf(form.symbol)]: Number(form.rate) } : undefined,
  };
}

/** The select styling shared across tool forms (native, accessible). */
const selectClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

/**
 * Position size calculator. Math runs in the pure engine — no database, no
 * price feed. Exchange rates are never invented: when the quote currency
 * differs from the account currency, the user supplies the rate.
 */
export function PositionSizeCalculator({ authenticated }: { authenticated: boolean }) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const { presets, save, remove } = usePresets("POSITION_SIZE", authenticated);

  const set = (key: keyof FormState) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const outcome: PositionSizeOutcome | null = useMemo(() => {
    if (!submitted) return null;
    return calculatePositionSize(toEngineInput(form));
  }, [form, submitted]);

  const hasRequiredInputs = form.accountBalance !== "" && form.entryPrice !== "" && form.stopLossPrice !== "";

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
                <FieldLabel htmlFor="ps-symbol">Instrument</FieldLabel>
                <select
                  id="ps-symbol"
                  className={selectClass}
                  value={form.symbol}
                  onChange={(event) => set("symbol")(event.target.value)}
                >
                  {SYMBOL_OPTIONS.map((symbol) => (
                    <option key={symbol} value={symbol}>
                      {symbol === CUSTOM_SYMBOL ? "Custom (supply specs)" : symbol}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="ps-currency">Account currency</FieldLabel>
                <select
                  id="ps-currency"
                  className={selectClass}
                  value={form.accountCurrency}
                  onChange={(event) => set("accountCurrency")(event.target.value)}
                >
                  {CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="ps-balance">Account balance ({form.accountCurrency})</FieldLabel>
              <Input
                id="ps-balance"
                inputMode="decimal"
                value={form.accountBalance}
                onChange={(event) => set("accountBalance")(event.target.value)}
                placeholder="10000"
              />
              <FieldError />
            </Field>

            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Risk mode</legend>
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="ps-risk-mode"
                    checked={form.riskMode === "PERCENT"}
                    onChange={() => set("riskMode")("PERCENT")}
                    className="size-4 accent-primary"
                  />
                  Percentage
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="ps-risk-mode"
                    checked={form.riskMode === "FIXED"}
                    onChange={() => set("riskMode")("FIXED")}
                    className="size-4 accent-primary"
                  />
                  Fixed amount
                </label>
              </div>
              {form.riskMode === "PERCENT" ? (
                <Field>
                  <FieldLabel htmlFor="ps-risk-percent">Risk percentage (%)</FieldLabel>
                  <Input
                    id="ps-risk-percent"
                    inputMode="decimal"
                    value={form.riskPercent}
                    onChange={(event) => set("riskPercent")(event.target.value)}
                  />
                </Field>
              ) : (
                <Field>
                  <FieldLabel htmlFor="ps-risk-amount">Fixed risk amount ({form.accountCurrency})</FieldLabel>
                  <Input
                    id="ps-risk-amount"
                    inputMode="decimal"
                    value={form.riskAmount}
                    onChange={(event) => set("riskAmount")(event.target.value)}
                  />
                </Field>
              )}
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="ps-direction">Direction</FieldLabel>
                <select
                  id="ps-direction"
                  className={selectClass}
                  value={form.tradeDirection}
                  onChange={(event) => set("tradeDirection")(event.target.value as "BUY" | "SELL")}
                >
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="ps-entry">Entry price</FieldLabel>
                <Input
                  id="ps-entry"
                  inputMode="decimal"
                  value={form.entryPrice}
                  onChange={(event) => set("entryPrice")(event.target.value)}
                  placeholder="1.0850"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="ps-stop">Stop-loss price</FieldLabel>
                <Input
                  id="ps-stop"
                  inputMode="decimal"
                  value={form.stopLossPrice}
                  onChange={(event) => set("stopLossPrice")(event.target.value)}
                  placeholder="1.0800"
                />
                <FieldError />
              </Field>
            </div>

            <details className="rounded-lg border border-border px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">
                Specification overrides &amp; conversion rate
              </summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="ps-contract">Contract size (override)</FieldLabel>
                  <Input
                    id="ps-contract"
                    inputMode="decimal"
                    value={form.contractSize}
                    onChange={(event) => set("contractSize")(event.target.value)}
                    placeholder={form.symbol === "XAUUSD" ? "100" : "100000"}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="ps-pip">Pip size (override)</FieldLabel>
                  <Input
                    id="ps-pip"
                    inputMode="decimal"
                    value={form.pipSize}
                    onChange={(event) => set("pipSize")(event.target.value)}
                    placeholder={form.symbol === "USDJPY" ? "0.01" : "0.0001"}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="ps-rate">
                    {quoteCurrencyOf(form.symbol)}→{form.accountCurrency} rate
                  </FieldLabel>
                  <Input
                    id="ps-rate"
                    inputMode="decimal"
                    value={form.rate}
                    onChange={(event) => set("rate")(event.target.value)}
                    placeholder="1"
                  />
                </Field>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                The conversion rate is only needed when the quote currency differs from your account currency. The tool
                never invents exchange rates — use your broker&apos;s or a published rate.
              </p>
            </details>

            <div className="flex gap-2">
              <Button type="submit">Calculate position size</Button>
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
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Result — estimate
              </h2>
              <dl className="mt-2">
                <ResultRow label={`Risk amount (${form.accountCurrency})`} value={outcome.result.riskAmount.toLocaleString("en")} emphasis />
                <ResultRow label="Stop-loss distance (price)" value={outcome.result.stopDistancePrice.toString()} />
                <ResultRow label="Stop-loss distance (pips)" value={outcome.result.stopDistancePips.toString()} />
                <ResultRow label={`Pip value per lot (${form.accountCurrency})`} value={outcome.result.pipValuePerLotAccount.toString()} />
                <ResultRow label="Position size (lots)" value={outcome.result.lots.toString()} emphasis />
                <ResultRow label="Position size (units)" value={outcome.result.units.toLocaleString("en")} />
                <ResultRow label={`Estimated loss at stop (${form.accountCurrency})`} value={outcome.result.estimatedLossAtStop.toLocaleString("en")} />
                <ResultRow label="Risk of balance" value={`${outcome.result.riskPercentOfBalance}%`} />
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
              Enter your inputs and run the calculation. Results appear here with their assumptions — nothing is
              estimated until you ask for it.
            </CardContent>
          </Card>
        )}

        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">
            Risk amount = balance × risk% (or your fixed amount). Pip value per lot = contract size × pip size,
            converted into your account currency with the rate you supplied. Position size = risk amount ÷
            (stop distance in pips × pip value per lot), rounded down to 0.01 lots.
          </p>
        </FormulaNote>
      </div>
    </div>
  );
}
