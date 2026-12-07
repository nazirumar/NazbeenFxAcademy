"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveTradeAction } from "@/modules/journal/actions";
import { idleFormState } from "@/types/actions";
import { INSTRUMENT_SPECS } from "@/modules/tools/instruments";
import { computeTradeResult, fromMinorUnits, toMinorUnits } from "@/modules/journal/trade-calculations";
import { assessTradeProposal, rewardRiskFromPrices, riskPercentOfBalance, type TradeRiskContext } from "@/modules/journal/risk-guardrails";
import { anHourAgoLocalInputValue } from "@/modules/journal/time";

/**
 * Manual trade entry / edit form (Phase 07). Every financial field is
 * optional — students record what they have. When a closed trade has an exit
 * price and a lot size, the client shows a LIVE PREVIEW of the engine result;
 * the authoritative computation re-runs server-side on save. Manual results
 * are marked as MANUAL_ENTRY and are never overwritten.
 */

const SESSIONS = ["SYDNEY", "TOKYO", "LONDON", "NEW_YORK", "OVERLAP_LDNY", "OVERLAP_TKY_SYD"] as const;
const TIMEFRAMES = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1"] as const;

export interface TradeFormValues {
  accountId: string;
  symbol: string;
  instrumentCategory: string;
  direction: string;
  status: string;
  strategyId: string;
  setupId: string;
  tags: string;
  entryPrice: string;
  exitPrice: string;
  stopLossPrice: string;
  takeProfitPrice: string;
  lotSize: string;
  contractSize: string;
  pipSize: string;
  accountCurrency: string;
  conversionRate: string;
  plannedRisk: string;
  plannedRiskPercent: string;
  manualNetResult: string;
  manualGrossResult: string;
  commission: string;
  swap: string;
  fees: string;
  openAt: string;
  closeAt: string;
  entryTimeframe: string;
  higherTimeframe: string;
  session: string;
  entryReasoning: string;
  exitReasoning: string;
  managementNotes: string;
  emotionsBefore: string;
  emotionsDuring: string;
  emotionsAfter: string;
  disciplineRating: string;
  lessonsLearned: string;
  mistakes: string[];
}

export function TradeForm({
  accounts,
  strategies,
  setups,
  mistakeLabels,
  initialValues,
  tradeId,
  riskContext,
}: {
  accounts: { id: string; name: string; baseCurrency: string; initialBalanceMinor: string }[];
  strategies: { id: string; name: string }[];
  setups: { id: string; name: string; strategyId: string | null }[];
  mistakeLabels: { id: string; label: string }[];
  initialValues?: Partial<TradeFormValues>;
  tradeId?: string;
  riskContext?: TradeRiskContext;
}) {
  const [state, action, pending] = useActionState(saveTradeAction, idleFormState);
  const router = useRouter();
  const [values, setValues] = useState<TradeFormValues>({
    accountId: initialValues?.accountId ?? "",
    symbol: initialValues?.symbol ?? "EURUSD",
    instrumentCategory: initialValues?.instrumentCategory ?? "FX_MAJOR",
    direction: initialValues?.direction ?? "BUY",
    status: initialValues?.status ?? "OPEN",
    strategyId: initialValues?.strategyId ?? "",
    setupId: initialValues?.setupId ?? "",
    tags: initialValues?.tags ?? "",
    entryPrice: initialValues?.entryPrice ?? "",
    exitPrice: initialValues?.exitPrice ?? "",
    stopLossPrice: initialValues?.stopLossPrice ?? "",
    takeProfitPrice: initialValues?.takeProfitPrice ?? "",
    lotSize: initialValues?.lotSize ?? "",
    contractSize: initialValues?.contractSize ?? "",
    pipSize: initialValues?.pipSize ?? "",
    accountCurrency: initialValues?.accountCurrency ?? "USD",
    conversionRate: initialValues?.conversionRate ?? "",
    plannedRisk: initialValues?.plannedRisk ?? "",
    plannedRiskPercent: initialValues?.plannedRiskPercent ?? "",
    manualNetResult: initialValues?.manualNetResult ?? "",
    manualGrossResult: initialValues?.manualGrossResult ?? "",
    commission: initialValues?.commission ?? "",
    swap: initialValues?.swap ?? "",
    fees: initialValues?.fees ?? "",
    openAt: initialValues?.openAt ?? anHourAgoLocalInputValue(),
    closeAt: initialValues?.closeAt ?? "",
    entryTimeframe: initialValues?.entryTimeframe ?? "",
    higherTimeframe: initialValues?.higherTimeframe ?? "",
    session: initialValues?.session ?? "",
    entryReasoning: initialValues?.entryReasoning ?? "",
    exitReasoning: initialValues?.exitReasoning ?? "",
    managementNotes: initialValues?.managementNotes ?? "",
    emotionsBefore: initialValues?.emotionsBefore ?? "",
    emotionsDuring: initialValues?.emotionsDuring ?? "",
    emotionsAfter: initialValues?.emotionsAfter ?? "",
    disciplineRating: initialValues?.disciplineRating ?? "",
    lessonsLearned: initialValues?.lessonsLearned ?? "",
    mistakes: initialValues?.mistakes ?? [],
  });

  const set = (key: keyof TradeFormValues) => (value: string) => setValues((prev) => ({ ...prev, [key]: value }));
  const toggleMistake = (label: string) =>
    setValues((prev) => ({
      ...prev,
      mistakes: prev.mistakes.includes(label) ? prev.mistakes.filter((item) => item !== label) : [...prev.mistakes, label],
    }));

  // Client-side engine preview for closed trades with enough data.
  const preview = useMemo(() => {
    if (values.status !== "CLOSED" || !values.entryPrice || (!values.exitPrice && !values.manualNetResult)) return null;
    const outcome = computeTradeResult({
      symbol: values.symbol,
      instrumentCategory: values.instrumentCategory as "FX_MAJOR",
      direction: values.direction as "BUY",
      accountCurrency: values.accountCurrency,
      entryPrice: values.entryPrice,
      exitPrice: values.exitPrice || undefined,
      lotSize: values.lotSize || undefined,
      contractSize: values.contractSize || undefined,
      pipSize: values.pipSize || undefined,
      conversionRate: values.conversionRate || undefined,
      commissionMinor: values.commission ? undefined : undefined,
      plannedRiskMinor: undefined,
    });
    return outcome.ok ? outcome.result : null;
  }, [values]);

  const selectedAccount = accounts.find((account) => account.id === values.accountId);
  const effectiveCurrency = values.accountCurrency || selectedAccount?.baseCurrency || "USD";
  const visibleSetups = values.strategyId ? setups.filter((setup) => setup.strategyId === values.strategyId || !setup.strategyId) : setups;

  // Planned risk as a percent of the account's starting balance. The explicit
  // % field wins; otherwise it is derived from the planned amount.
  const plannedRiskPercent = useMemo(() => {
    if (values.plannedRiskPercent.trim() !== "") {
      const explicit = Number(values.plannedRiskPercent);
      return Number.isFinite(explicit) && explicit >= 0 ? explicit : null;
    }
    if (!selectedAccount?.initialBalanceMinor || values.plannedRisk.trim() === "") return null;
    // Only derive a % when the risk amount and the balance share a currency.
    if (effectiveCurrency !== selectedAccount.baseCurrency) return null;
    try {
      const plannedMinor = toMinorUnits(values.plannedRisk, effectiveCurrency);
      return riskPercentOfBalance({
        plannedRiskMinor: plannedMinor,
        balanceMinor: BigInt(selectedAccount.initialBalanceMinor),
      });
    } catch {
      return null;
    }
  }, [values.plannedRisk, values.plannedRiskPercent, selectedAccount, effectiveCurrency]);

  const rewardRiskRatio = useMemo(
    () =>
      rewardRiskFromPrices({
        entry: values.entryPrice,
        stop: values.stopLossPrice,
        target: values.takeProfitPrice,
      }),
    [values.entryPrice, values.stopLossPrice, values.takeProfitPrice],
  );

  const guardrailFlags = useMemo(
    () =>
      riskContext
        ? assessTradeProposal({
            context: riskContext,
            proposal: {
              isNew: !tradeId,
              plannedRiskPercent,
              rewardRiskRatio,
            },
          })
        : [],
    [riskContext, tradeId, plannedRiskPercent, rewardRiskRatio],
  );

  // Rules that cannot be checked yet because the form lacks the data.
  const untestedGuardrails = riskContext
    ? [
        riskContext.maxRiskPerTradePercent !== null && plannedRiskPercent === null ? "max risk per trade" : null,
        riskContext.minRiskReward !== null && rewardRiskRatio === null ? "minimum reward:risk" : null,
      ].filter((item): item is string => item !== null)
    : [];

  const selectClass =
    "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";
  const textareaClass =
    "min-h-20 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <Card>
      <CardContent className="p-6">
        <form action={action} className="space-y-6">
          {tradeId ? <input type="hidden" name="tradeId" value={tradeId} /> : null}
          {state.status === "error" ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {state.message}
            </p>
          ) : null}

          {/* Identification */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Identification</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="t-symbol">Instrument symbol</FieldLabel>
                <select id="t-symbol" name="symbol" className={selectClass} value={values.symbol} onChange={(event) => set("symbol")(event.target.value)}>
                  {[...INSTRUMENT_SPECS.map((spec) => spec.symbol), "CUSTOM"].map((symbol) => (
                    <option key={symbol} value={symbol}>{symbol}</option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-category">Instrument category</FieldLabel>
                <select id="t-category" name="instrumentCategory" className={selectClass} value={values.instrumentCategory} onChange={(event) => set("instrumentCategory")(event.target.value)}>
                  {["FX_MAJOR", "FX_MINOR", "JPY_QUOTE", "METAL", "INDEX", "CRYPTO", "COMMODITY", "CUSTOM"].map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-direction">Direction</FieldLabel>
                <select id="t-direction" name="direction" className={selectClass} value={values.direction} onChange={(event) => set("direction")(event.target.value)}>
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-account">Journal account (optional)</FieldLabel>
                <select id="t-account" name="accountId" className={selectClass} value={values.accountId} onChange={(event) => set("accountId")(event.target.value)}>
                  <option value="">No account</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name} ({account.baseCurrency})</option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-strategy">Strategy (optional)</FieldLabel>
                <select id="t-strategy" name="strategyId" className={selectClass} value={values.strategyId} onChange={(event) => set("strategyId")(event.target.value)}>
                  <option value="">No strategy</option>
                  {strategies.map((strategy) => (
                    <option key={strategy.id} value={strategy.id}>{strategy.name}</option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-setup">Setup (optional)</FieldLabel>
                <select id="t-setup" name="setupId" className={selectClass} value={values.setupId} onChange={(event) => set("setupId")(event.target.value)}>
                  <option value="">No setup</option>
                  {visibleSetups.map((setup) => (
                    <option key={setup.id} value={setup.id}>{setup.name}</option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-status">Trade status</FieldLabel>
                <select id="t-status" name="status" className={selectClass} value={values.status} onChange={(event) => set("status")(event.target.value)}>
                  <option value="OPEN">OPEN</option>
                  <option value="CLOSED">CLOSED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
                <FieldError />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-tags">Custom tags (comma-separated)</FieldLabel>
                <Input id="t-tags" name="tags" value={values.tags} onChange={(event) => set("tags")(event.target.value)} placeholder="a+, sweep" />
              </Field>
            </div>
          </fieldset>

          {/* Prices & size */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Prices &amp; size</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field>
                <FieldLabel htmlFor="t-entry">Entry price</FieldLabel>
                <Input id="t-entry" name="entryPrice" inputMode="decimal" value={values.entryPrice} onChange={(event) => set("entryPrice")(event.target.value)} />
                <FieldError>{state.fieldErrors?.entryPrice?.[0]}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-exit">Exit price (closed trades)</FieldLabel>
                <Input id="t-exit" name="exitPrice" inputMode="decimal" value={values.exitPrice} onChange={(event) => set("exitPrice")(event.target.value)} />
                <FieldError>{state.fieldErrors?.exitPrice?.[0]}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-sl">Stop-loss price (optional)</FieldLabel>
                <Input id="t-sl" name="stopLossPrice" inputMode="decimal" value={values.stopLossPrice} onChange={(event) => set("stopLossPrice")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-tp">Take-profit price (optional)</FieldLabel>
                <Input id="t-tp" name="takeProfitPrice" inputMode="decimal" value={values.takeProfitPrice} onChange={(event) => set("takeProfitPrice")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-lots">Lot size (optional)</FieldLabel>
                <Input id="t-lots" name="lotSize" inputMode="decimal" value={values.lotSize} onChange={(event) => set("lotSize")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-contract">Contract size (optional override)</FieldLabel>
                <Input id="t-contract" name="contractSize" inputMode="decimal" value={values.contractSize} onChange={(event) => set("contractSize")(event.target.value)} placeholder={values.symbol === "XAUUSD" ? "100" : "100000"} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-pip">Pip size (optional override)</FieldLabel>
                <Input id="t-pip" name="pipSize" inputMode="decimal" value={values.pipSize} onChange={(event) => set("pipSize")(event.target.value)} placeholder={values.symbol === "USDJPY" ? "0.01" : "0.0001"} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-currency">Account currency</FieldLabel>
                <select id="t-currency" name="accountCurrency" className={selectClass} value={values.accountCurrency} onChange={(event) => set("accountCurrency")(event.target.value)}>
                  {["USD", "NGN", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "ZAR", "KES", "GHS"].map((code) => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </select>
              </Field>
            </div>
            {selectedAccount && selectedAccount.baseCurrency !== values.accountCurrency ? (
              <p className="text-xs text-warning">The selected account uses {selectedAccount.baseCurrency} — keep the account currency consistent with the account you record.</p>
            ) : null}
          </fieldset>

          {/* Financials */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Financials ({effectiveCurrency})</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field>
                <FieldLabel htmlFor="t-conv">{values.symbol === "USDJPY" ? "JPY" : "USD"}→{effectiveCurrency} rate (calculated results)</FieldLabel>
                <Input id="t-conv" name="conversionRate" inputMode="decimal" value={values.conversionRate} onChange={(event) => set("conversionRate")(event.target.value)} placeholder="1" />
                <FieldError />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-prisk">Planned risk amount</FieldLabel>
                <Input id="t-prisk" name="plannedRisk" inputMode="decimal" value={values.plannedRisk} onChange={(event) => set("plannedRisk")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-priskpct">Planned risk %</FieldLabel>
                <Input id="t-priskpct" name="plannedRiskPercent" inputMode="decimal" value={values.plannedRiskPercent} onChange={(event) => set("plannedRiskPercent")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-commission">Commission</FieldLabel>
                <Input id="t-commission" name="commission" inputMode="decimal" value={values.commission} onChange={(event) => set("commission")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-swap">Swap</FieldLabel>
                <Input id="t-swap" name="swap" inputMode="decimal" value={values.swap} onChange={(event) => set("swap")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-fees">Other fees</FieldLabel>
                <Input id="t-fees" name="fees" inputMode="decimal" value={values.fees} onChange={(event) => set("fees")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-mnet">Manual net result (optional)</FieldLabel>
                <Input id="t-mnet" name="manualNetResult" inputMode="decimal" value={values.manualNetResult} onChange={(event) => set("manualNetResult")(event.target.value)} placeholder="-120.50" />
                <FieldError />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-mgross">Manual gross result (optional)</FieldLabel>
                <Input id="t-mgross" name="manualGrossResult" inputMode="decimal" value={values.manualGrossResult} onChange={(event) => set("manualGrossResult")(event.target.value)} />
                <FieldError />
              </Field>
            </div>
            <p className="text-xs text-muted-foreground">
              Manual results are stored exactly as you enter them and marked “manually entered” — the journal never overwrites them.
              Calculated results need a conversion rate when the quote currency differs from {effectiveCurrency}; the journal never invents rates.
            </p>
          </fieldset>

          {/* Personal risk guardrails — warnings only, never a broker rule. */}
          {riskContext ? (
            <div
              className={`rounded-lg border px-4 py-3 text-sm ${
                guardrailFlags.some((flag) => flag.level === "breached")
                  ? "border-destructive/40 bg-destructive/10"
                  : guardrailFlags.length > 0
                    ? "border-warning/40 bg-warning/10"
                    : "border-border bg-muted/40"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <ShieldCheck className="size-4 text-primary" aria-hidden="true" /> Risk guardrails
                </p>
                <Link href="/dashboard/journal/settings" className="text-xs font-medium text-primary underline-offset-4 hover:underline">
                  Edit rules
                </Link>
              </div>

              {!riskContext.hasRules ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  No personal risk rules configured yet. Set a max risk %, a daily loss limit and a max trades per day in{" "}
                  <Link href="/dashboard/journal/settings" className="underline underline-offset-4">journal settings</Link> to see warnings here.
                </p>
              ) : (
                <>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {riskContext.tradesToday} trade(s) opened today
                    {riskContext.maxTradesPerDay !== null ? ` of your ${riskContext.maxTradesPerDay} allowed` : ""}
                    {plannedRiskPercent !== null
                      ? ` · planned risk ${plannedRiskPercent.toFixed(2)}% of the account starting balance${
                          riskContext.maxRiskPerTradePercent !== null ? ` (cap ${riskContext.maxRiskPerTradePercent}%)` : ""
                        }`
                      : ""}
                    {rewardRiskRatio !== null
                      ? ` · planned reward:risk 1:${rewardRiskRatio.toFixed(2)}${
                          riskContext.minRiskReward !== null ? ` (minimum 1:${riskContext.minRiskReward})` : ""
                        }`
                      : ""}
                    .
                  </p>
                  {guardrailFlags.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {guardrailFlags.map((flag) => (
                        <li
                          key={flag.id}
                          className={`flex items-start gap-2 text-xs ${
                            flag.level === "breached" ? "text-destructive" : "text-warning"
                          }`}
                        >
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                          {flag.message}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 flex items-start gap-2 text-xs">
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />
                      <span className={untestedGuardrails.length > 0 ? "text-muted-foreground" : "text-success"}>
                        {untestedGuardrails.length === 0
                          ? "Within your recorded guardrails for this trade."
                          : `No breach in the rules that could be checked. Not yet testable: ${untestedGuardrails.join(" and ")} — add the planned data to test them.`}
                      </span>
                    </p>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    These are your own education-only rules — not broker-enforced restrictions, and they never block a save.
                  </p>
                </>
              )}
            </div>
          ) : null}

          {/* Timing */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timing</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="t-open">Open date &amp; time</FieldLabel>
                <Input id="t-open" name="openAt" type="datetime-local" value={values.openAt} onChange={(event) => set("openAt")(event.target.value)} />
                <FieldError>{state.fieldErrors?.openAt?.[0]}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-close">Close date &amp; time (closed trades)</FieldLabel>
                <Input id="t-close" name="closeAt" type="datetime-local" value={values.closeAt} onChange={(event) => set("closeAt")(event.target.value)} />
                <FieldError>{state.fieldErrors?.closeAt?.[0]}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-etf">Entry timeframe</FieldLabel>
                <select id="t-etf" name="entryTimeframe" className={selectClass} value={values.entryTimeframe} onChange={(event) => set("entryTimeframe")(event.target.value)}>
                  <option value="">—</option>
                  {TIMEFRAMES.map((tf) => <option key={tf} value={tf}>{tf}</option>)}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-htf">Higher timeframe</FieldLabel>
                <select id="t-htf" name="higherTimeframe" className={selectClass} value={values.higherTimeframe} onChange={(event) => set("higherTimeframe")(event.target.value)}>
                  <option value="">—</option>
                  {TIMEFRAMES.map((tf) => <option key={tf} value={tf}>{tf}</option>)}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-session">Trading session</FieldLabel>
                <select id="t-session" name="session" className={selectClass} value={values.session} onChange={(event) => set("session")(event.target.value)}>
                  <option value="">—</option>
                  {SESSIONS.map((session) => <option key={session} value={session}>{session.replace("OVERLAP_", "Overlap ")}</option>)}
                </select>
              </Field>
            </div>
          </fieldset>

          {/* Reflection */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reflection</legend>
            <div className="grid gap-4 lg:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="t-ereason">Entry reasoning</FieldLabel>
                <textarea id="t-ereason" name="entryReasoning" className={textareaClass} value={values.entryReasoning} onChange={(event) => set("entryReasoning")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-xreason">Exit reasoning</FieldLabel>
                <textarea id="t-xreason" name="exitReasoning" className={textareaClass} value={values.exitReasoning} onChange={(event) => set("exitReasoning")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-manage">Trade management notes</FieldLabel>
                <textarea id="t-manage" name="managementNotes" className={textareaClass} value={values.managementNotes} onChange={(event) => set("managementNotes")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-lessons">Lessons learned</FieldLabel>
                <textarea id="t-lessons" name="lessonsLearned" className={textareaClass} value={values.lessonsLearned} onChange={(event) => set("lessonsLearned")(event.target.value)} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="t-eb">Emotions before entry</FieldLabel>
                <Input id="t-eb" name="emotionsBefore" value={values.emotionsBefore} onChange={(event) => set("emotionsBefore")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-ed">Emotions during the trade</FieldLabel>
                <Input id="t-ed" name="emotionsDuring" value={values.emotionsDuring} onChange={(event) => set("emotionsDuring")(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="t-ea">Emotions after exit</FieldLabel>
                <Input id="t-ea" name="emotionsAfter" value={values.emotionsAfter} onChange={(event) => set("emotionsAfter")(event.target.value)} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="t-disc">Discipline rating (1–10)</FieldLabel>
              <Input id="t-disc" name="disciplineRating" inputMode="numeric" value={values.disciplineRating} onChange={(event) => set("disciplineRating")(event.target.value)} placeholder="8" />
              <FieldError />
            </Field>
            {mistakeLabels.length > 0 ? (
              <fieldset className="rounded-lg border border-border px-4 py-3">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mistakes on this trade (optional)</legend>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                  {mistakeLabels.map((mistake) => (
                    <label key={mistake.id} className="flex items-center gap-2 text-sm text-foreground">
                      <input
                        type="checkbox"
                        name="mistakes"
                        value={mistake.label}
                        checked={values.mistakes.includes(mistake.label)}
                        onChange={() => toggleMistake(mistake.label)}
                        className="size-4 accent-primary"
                      />
                      {mistake.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
          </fieldset>

          {/* Engine preview for closed trades */}
          {preview ? (
            <div className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
              <p className="flex items-center gap-2 font-medium text-primary">
                <AlertTriangle className="size-4" aria-hidden="true" /> Engine preview — estimate
              </p>
              <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Pip movement</dt><dd className="tabular-nums">{preview.pipMovement ?? "—"}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Net P&L ({effectiveCurrency})</dt><dd className="tabular-nums">{preview.netPnlMinor === null ? "—" : fromPreview(preview.netPnlMinor, effectiveCurrency)}</dd></div>
              </dl>
              <p className="mt-1 text-xs text-muted-foreground">The server recomputes this on save and stores the method (calculated vs manual) alongside the result.</p>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : tradeId ? "Save changes" : "Record trade"}</Button>
            <Button type="button" variant="outline" onClick={() => {
              if (tradeId) router.push(`/dashboard/journal/trades/${tradeId}`);
              else router.push("/dashboard/journal/trades");
            }}>
              <RotateCcw className="size-3.5" aria-hidden="true" /> Cancel
            </Button>
            <Link href="/dashboard/journal/settings" className="self-center text-sm text-muted-foreground underline-offset-4 hover:underline">
              Manage strategies &amp; setups in Settings
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function fromPreview(minor: bigint, currency: string): string {
  return `${minor < 0n ? "−" : "+"}${currency} ${fromMinorUnits(minor < 0n ? -minor : minor, currency).toFixed(2)}`;
}
