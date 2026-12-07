"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/shared/currency-field";
import { InstrumentField } from "@/components/tools/instrument-field";
import {
  compactForm,
  FormulaNote,
  PresetControls,
  ResultRow,
  ValidationError,
  usePresets,
} from "@/components/tools/calculator-shared";
import {
  calculateRiskReward,
  riskRewardInputSchema,
  type RiskRewardInput,
  type RiskRewardOutcome,
} from "@/modules/tools/risk-reward";
import { quoteCurrencyFromSymbol } from "@/modules/tools/instruments";

interface FormState {
  symbol: string;
  accountCurrency: string;
  accountBalance: string;
  tradeDirection: "BUY" | "SELL";
  entryPrice: string;
  stopLossPrice: string;
  takeProfitPrice: string;
  lots: string;
  riskAmount: string;
  riskCapPercent: string;
  contractSize: string;
  pipSize: string;
  pipValueOverride: string;
  rate: string;
}

const EMPTY: FormState = {
  symbol: "EURUSD",
  accountCurrency: "USD",
  accountBalance: "",
  tradeDirection: "BUY",
  entryPrice: "",
  stopLossPrice: "",
  takeProfitPrice: "",
  lots: "",
  riskAmount: "",
  riskCapPercent: "",
  contractSize: "",
  pipSize: "",
  pipValueOverride: "",
  rate: "",
};

function quoteCurrencyOf(symbol: string): string {
  return quoteCurrencyFromSymbol(symbol) || "QUOTE";
}

function toEngineInput(form: FormState): RiskRewardInput {
  const quote = quoteCurrencyFromSymbol(form.symbol);
  return {
    symbol: form.symbol,
    accountCurrency: form.accountCurrency,
    accountBalance: Number(form.accountBalance || "0"),
    tradeDirection: form.tradeDirection,
    entryPrice: Number(form.entryPrice || "0"),
    stopLossPrice: Number(form.stopLossPrice || "0"),
    takeProfitPrice: Number(form.takeProfitPrice || "0"),
    lots: form.lots !== "" ? Number(form.lots) : undefined,
    riskAmount: form.riskAmount !== "" ? Number(form.riskAmount) : undefined,
    contractSize: form.contractSize !== "" ? Number(form.contractSize) : undefined,
    pipSize: form.pipSize !== "" ? Number(form.pipSize) : undefined,
    pipValueOverride: form.pipValueOverride !== "" ? Number(form.pipValueOverride) : undefined,
    conversionRates:
      form.rate !== "" && quote ? { [quote]: Number(form.rate) } : undefined,
  };
}

const selectClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

/**
 * Risk/reward calculator. BUY: risk = entry − stop, reward = target − entry.
 * SELL: risk = stop − entry, reward = entry − target. Break-even win rate is
 * labeled as a pre-cost mathematical estimate everywhere it is shown.
 */
export function RiskRewardCalculator({ authenticated }: { authenticated: boolean }) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const { presets, save, remove } = usePresets("RISK_REWARD", authenticated);

  const set = (key: keyof FormState) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const outcome: RiskRewardOutcome | null = useMemo(() => {
    if (!submitted) return null;
    return calculateRiskReward(toEngineInput(form));
  }, [form, submitted]);

  const clientIssues = useMemo(() => {
    const parsed = riskRewardInputSchema.safeParse(toEngineInput(form));
    return parsed.success ? null : (parsed.error.issues[0]?.message ?? null);
  }, [form]);

  const hasRequiredInputs =
    form.accountBalance !== "" && form.entryPrice !== "" && form.stopLossPrice !== "" && form.takeProfitPrice !== "";

  const riskCap = Number(form.riskCapPercent);
  const capIsSet = form.riskCapPercent.trim() !== "" && Number.isFinite(riskCap) && riskCap > 0;
  const capExceeded =
    capIsSet &&
    outcome?.ok === true &&
    Number(outcome.result.riskPercentOfBalance) > riskCap;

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
            <div className="grid gap-4 sm:grid-cols-3">
              <InstrumentField
                id="rr-symbol"
                name="symbol"
                value={form.symbol}
                onChange={set("symbol")}
              />
              <CurrencyField
                id="rr-currency"
                name="accountCurrency"
                value={form.accountCurrency}
                onChange={set("accountCurrency")}
              />
              <Field>
                <FieldLabel htmlFor="rr-direction">Direction</FieldLabel>
                <select
                  id="rr-direction"
                  className={selectClass}
                  value={form.tradeDirection}
                  onChange={(event) => set("tradeDirection")(event.target.value as "BUY" | "SELL")}
                >
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="rr-entry">Entry price</FieldLabel>
                <Input id="rr-entry" inputMode="decimal" value={form.entryPrice} onChange={(event) => set("entryPrice")(event.target.value)} placeholder="1.0850" />
              </Field>
              <Field>
                <FieldLabel htmlFor="rr-stop">Stop-loss price</FieldLabel>
                <Input id="rr-stop" inputMode="decimal" value={form.stopLossPrice} onChange={(event) => set("stopLossPrice")(event.target.value)} placeholder="1.0800" />
              </Field>
              <Field>
                <FieldLabel htmlFor="rr-target">Take-profit price</FieldLabel>
                <Input id="rr-target" inputMode="decimal" value={form.takeProfitPrice} onChange={(event) => set("takeProfitPrice")(event.target.value)} placeholder="1.0950" />
              </Field>
            </div>
            <ValidationError message={clientIssues && hasRequiredInputs ? clientIssues : null} />

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="rr-balance">Account balance ({form.accountCurrency})</FieldLabel>
                <Input id="rr-balance" inputMode="decimal" value={form.accountBalance} onChange={(event) => set("accountBalance")(event.target.value)} placeholder="10000" />
                <FieldError />
              </Field>
              <Field>
                <FieldLabel htmlFor="rr-cap">Risk cap (% of balance, optional)</FieldLabel>
                <Input id="rr-cap" inputMode="decimal" value={form.riskCapPercent} onChange={(event) => set("riskCapPercent")(event.target.value)} placeholder="1" />
                <p className="mt-1 text-xs text-muted-foreground">Your own educational cap — not a broker restriction.</p>
              </Field>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Size — enter a lot size OR a risk amount (the other is calculated)
              </legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="rr-lots">Lot size (optional)</FieldLabel>
                  <Input id="rr-lots" inputMode="decimal" value={form.lots} onChange={(event) => set("lots")(event.target.value)} placeholder="0.5" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="rr-risk-amount">Risk amount ({form.accountCurrency}, optional)</FieldLabel>
                  <Input id="rr-risk-amount" inputMode="decimal" value={form.riskAmount} onChange={(event) => set("riskAmount")(event.target.value)} placeholder="100" />
                </Field>
              </div>
            </fieldset>

            <details className="rounded-lg border border-border px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">Specification overrides &amp; conversion</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="rr-contract">Contract size (override)</FieldLabel>
                  <Input
                    id="rr-contract"
                    inputMode="decimal"
                    value={form.contractSize}
                    onChange={(event) => set("contractSize")(event.target.value)}
                    placeholder="100000"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="rr-pip">Pip size (override)</FieldLabel>
                  <Input
                    id="rr-pip"
                    inputMode="decimal"
                    value={form.pipSize}
                    onChange={(event) => set("pipSize")(event.target.value)}
                    placeholder={quoteCurrencyOf(form.symbol) === "JPY" ? "0.01" : "0.0001"}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="rr-pip-override">Pip value override ({form.accountCurrency}/lot)</FieldLabel>
                  <Input id="rr-pip-override" inputMode="decimal" value={form.pipValueOverride} onChange={(event) => set("pipValueOverride")(event.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="rr-rate">{quoteCurrencyOf(form.symbol)}→{form.accountCurrency} rate</FieldLabel>
                  <Input id="rr-rate" inputMode="decimal" value={form.rate} onChange={(event) => set("rate")(event.target.value)} placeholder="1" />
                </Field>
              </div>
            </details>

            <div className="flex gap-2">
              <Button type="submit">Calculate risk / reward</Button>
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
                <ResultRow label="Risk / reward ratio" value={`1 : ${outcome.result.riskRewardRatio}`} emphasis />
                <ResultRow label="Break-even win rate (before costs)" value={`${outcome.result.breakEvenWinRatePercent}%`} emphasis />
                <ResultRow label="Risk distance (price / pips)" value={`${outcome.result.riskDistancePrice} / ${outcome.result.riskPips}`} />
                <ResultRow label="Reward distance (price / pips)" value={`${outcome.result.rewardDistancePrice} / ${outcome.result.rewardPips}`} />
                {outcome.result.lots !== null ? (
                  <ResultRow label="Position size (lots)" value={outcome.result.lots.toString()} />
                ) : null}
                {outcome.result.pipValuePerLotAccount !== null ? (
                  <ResultRow label={`Pip value per lot (${form.accountCurrency})`} value={outcome.result.pipValuePerLotAccount.toLocaleString("en")} />
                ) : null}
                <ResultRow label={`Estimated potential profit (${form.accountCurrency})`} value={`+${outcome.result.estimatedPotentialProfit.toLocaleString("en")}`} />
                <ResultRow label={`Estimated potential loss (${form.accountCurrency})`} value={`−${outcome.result.estimatedPotentialLoss.toLocaleString("en")}`} />
                <ResultRow label="Risk of balance" value={`${outcome.result.riskPercentOfBalance}%`} />
                <ResultRow label="Reward of balance" value={`${outcome.result.rewardPercentOfBalance}%`} />
              </dl>
              {capExceeded ? (
                <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  This position risks {outcome.result.riskPercentOfBalance}% of the balance — above the {riskCap}% cap
                  you entered. The cap is your own input, not a broker restriction.
                </p>
              ) : capIsSet && outcome.ok ? (
                <p className="mt-3 text-xs text-success">
                  Within the {riskCap}% cap you entered ({outcome.result.riskPercentOfBalance}% of balance).
                </p>
              ) : null}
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
              Enter the trade levels and either a lot size or a risk budget. The ratio and break-even win rate appear
              immediately after calculation — labeled as mathematical estimates before costs.
            </CardContent>
          </Card>
        )}

        <FormulaNote>
          <p className="font-medium text-foreground">How it works</p>
          <p className="mt-1">
            BUY: risk = entry − stop, reward = target − entry. SELL: risk = stop − entry, reward = entry − target.
            Ratio = reward ÷ risk. Break-even win rate = risk ÷ (risk + reward) × 100 — the win rate needed to break
            even BEFORE spreads, commissions, slippage and swaps. A favourable ratio does not guarantee profitability.
          </p>
        </FormulaNote>
      </div>
    </div>
  );
}
