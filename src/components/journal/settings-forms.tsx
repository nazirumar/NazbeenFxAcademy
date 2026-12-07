"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import {
  archiveMistakeLabelAction,
  deleteAccountAction,
  deleteRuleAction,
  saveAccountAction,
  saveMistakeLabelAction,
  savePreferencesAction,
  saveRuleAction,
} from "@/modules/journal/actions";
import { idleFormState } from "@/types/actions";
import { COMMON_CURRENCY_CODES } from "@/config/currencies";
import { describeRiskRule, RISK_RULE_META, type RiskRuleType } from "@/modules/journal/risk-guardrails";

const selectClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

/** Journal settings: accounts, preferences, personal rules, mistake labels. */
export function SettingsForms({
  accounts,
  preferences,
  mistakeLabels,
  rules,
}: {
  accounts: {
    id: string;
    name: string;
    brokerName: string | null;
    accountType: string;
    baseCurrency: string;
    initialBalance: string;
    startingDate: string;
    notes: string;
    archived: boolean;
  }[];
  preferences: { timezone: string; defaultAccountId: string | null; defaultRiskPercent: string | null; defaultSession: string | null; defaultEntryTimeframe: string | null };
  mistakeLabels: { id: string; label: string }[];
  rules: { id: string; ruleType: string; value: string }[];
}) {
  const router = useRouter();
  const [accountState, accountAction, accountPending] = useActionState(saveAccountAction, idleFormState);
  const [prefsState, prefsAction, prefsPending] = useActionState(savePreferencesAction, idleFormState);
  const [ruleState, ruleAction, rulePending] = useActionState(saveRuleAction, idleFormState);
  const [ruleType, setRuleType] = useState<RiskRuleType>("MAX_RISK_PER_TRADE");
  const [labelState, labelAction, labelPending] = useActionState(saveMistakeLabelAction, idleFormState);

  const timezones = [
    "UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago",
    "Asia/Tokyo", "Asia/Dubai", "Australia/Sydney", "Africa/Lagos", "Africa/Johannesburg",
  ];

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Create a journal account</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            A journal classification — never a broker connection. No passwords, investor credentials or API keys are ever requested or stored.
          </p>
          <form action={accountAction} className="mt-3 space-y-4">
            {accountState.status !== "idle" ? (
              <p role={accountState.status === "error" ? "alert" : undefined} className={`rounded-lg border px-4 py-3 text-sm ${accountState.status === "error" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-success/40 bg-success/10 text-success"}`}>
                {accountState.message}
              </p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="a-name">Account name</FieldLabel>
                <Input id="a-name" name="name" required minLength={2} maxLength={60} placeholder="e.g. Exness Demo" />
              </Field>
              <Field>
                <FieldLabel htmlFor="a-broker">Broker name (optional)</FieldLabel>
                <Input id="a-broker" name="brokerName" maxLength={60} />
              </Field>
              <Field>
                <FieldLabel htmlFor="a-type">Account type</FieldLabel>
                <select id="a-type" name="accountType" className={selectClass} defaultValue="DEMO">
                  <option value="DEMO">DEMO</option>
                  <option value="LIVE">LIVE</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="a-currency">Base currency</FieldLabel>
                <Input
                  id="a-currency"
                  name="baseCurrency"
                  list="a-currency-options"
                  defaultValue="USD"
                  maxLength={3}
                  autoComplete="off"
                  spellCheck={false}
                  className="uppercase"
                />
                <datalist id="a-currency-options">
                  {COMMON_CURRENCY_CODES.map((code) => (
                    <option key={code} value={code} />
                  ))}
                </datalist>
                <p className="mt-1 text-xs text-muted-foreground">
                  Pick a common code or type any 3-letter currency your broker uses.
                </p>
              </Field>
              <Field>
                <FieldLabel htmlFor="a-balance">Initial balance</FieldLabel>
                <Input id="a-balance" name="initialBalance" inputMode="decimal" required placeholder="10000" />
                <FieldError>{accountState.fieldErrors?.initialBalance?.[0]}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="a-date">Starting date (optional)</FieldLabel>
                <Input id="a-date" name="startingDate" type="date" />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="a-notes">Notes (optional)</FieldLabel>
              <Input id="a-notes" name="notes" maxLength={2000} />
            </Field>
            <Button type="submit" disabled={accountPending}>{accountPending ? "Saving…" : "Create account"}</Button>
          </form>

          {accounts.length > 0 ? (
            <ul className="mt-5 space-y-3">
              {accounts.map((account) => (
                <li key={account.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-4">
                  <div>
                    <p className="font-medium text-foreground">
                      {account.name} <span className="ml-1 text-xs text-muted-foreground">({account.accountType} · {account.baseCurrency} {account.initialBalance})</span>
                      {account.archived ? <span className="ml-2 text-xs text-muted-foreground">· archived</span> : null}
                    </p>
                    {account.brokerName ? <p className="text-xs text-muted-foreground">Broker: {account.brokerName}</p> : null}
                  </div>
                  <ConfirmDialog
                    trigger={<Button size="sm" variant="destructive">Delete</Button>}
                    title="Delete this account?"
                    description="Trades recorded on this account are kept but lose their account reference. This cannot be undone."
                    confirmLabel="Delete account"
                    destructive
                    onConfirm={async () => {
                      const result = await deleteAccountAction(account.id);
                      if (result.ok) {
                        toast.success("Account deleted.");
                        router.refresh();
                      } else {
                        toast.error(result.error.message);
                      }
                      return { ok: result.ok };
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Journal preferences</h2>
          <form action={prefsAction} className="mt-3 space-y-4">
            {prefsState.status !== "idle" ? (
              <p role={prefsState.status === "error" ? "alert" : undefined} className={`rounded-lg border px-4 py-3 text-sm ${prefsState.status === "error" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-success/40 bg-success/10 text-success"}`}>
                {prefsState.message}
              </p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field>
                <FieldLabel htmlFor="p-tz">Calendar &amp; summary timezone</FieldLabel>
                <select id="p-tz" name="timezone" className={selectClass} defaultValue={preferences.timezone || "UTC"}>
                  {timezones.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="p-account">Default account</FieldLabel>
                <select id="p-account" name="defaultAccountId" className={selectClass} defaultValue={preferences.defaultAccountId ?? ""}>
                  <option value="">None</option>
                  {accounts.filter((account) => !account.archived).map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="p-risk">Default risk %</FieldLabel>
                <Input id="p-risk" name="defaultRiskPercent" inputMode="decimal" defaultValue={preferences.defaultRiskPercent ?? ""} />
              </Field>
              <Field>
                <FieldLabel htmlFor="p-session">Default session</FieldLabel>
                <select id="p-session" name="defaultSession" className={selectClass} defaultValue={preferences.defaultSession ?? ""}>
                  <option value="">—</option>
                  {["SYDNEY", "TOKYO", "LONDON", "NEW_YORK"].map((session) => <option key={session} value={session}>{session}</option>)}
                </select>
              </Field>
            </div>
            <Button type="submit" disabled={prefsPending}>{prefsPending ? "Saving…" : "Save preferences"}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Personal trading rules</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Tracking preferences for your discipline reports and journal warnings — these are NOT broker-enforced restrictions.
          </p>
          <form action={ruleAction} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            {ruleState.status !== "idle" ? (
              <p role={ruleState.status === "error" ? "alert" : undefined} className={`text-sm sm:col-span-3 ${ruleState.status === "error" ? "text-destructive" : "text-success"}`}>{ruleState.message}</p>
            ) : null}
            <Field>
              <FieldLabel htmlFor="ru-type">Rule</FieldLabel>
              <select
                id="ru-type"
                name="ruleType"
                className={selectClass}
                value={ruleType}
                onChange={(event) => setRuleType(event.target.value as RiskRuleType)}
              >
                {(Object.keys(RISK_RULE_META) as RiskRuleType[]).map((type) => (
                  <option key={type} value={type}>{RISK_RULE_META[type].label}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">{RISK_RULE_META[ruleType].help}</p>
            </Field>
            <Field>
              <FieldLabel htmlFor="ru-value">Value</FieldLabel>
              <Input id="ru-value" name="value" required maxLength={200} placeholder={RISK_RULE_META[ruleType].placeholder} />
              <FieldError>{ruleState.fieldErrors?.value?.[0]}</FieldError>
            </Field>
            <Button type="submit" disabled={rulePending}>{rulePending ? "Saving…" : "Save rule"}</Button>
          </form>
          {rules.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {rules.map((rule) => (
                <li key={rule.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="text-foreground">{describeRiskRule(rule.ruleType, rule.value)}</span>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      void (async () => {
                        const result = await deleteRuleAction(rule.id);
                        if (result.ok) {
                          toast.success("Rule removed.");
                          router.refresh();
                        } else {
                          toast.error(result.error.message);
                        }
                      })();
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Mistake labels</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Behavioural labels for your own reflection — educational tracking, never medical or psychological judgments.
          </p>
          <form action={labelAction} className="mt-3 flex flex-wrap items-end gap-3">
            {labelState.status !== "idle" ? (
              <p className={`text-sm ${labelState.status === "error" ? "text-destructive" : "text-success"}`}>{labelState.message}</p>
            ) : null}
            <Field>
              <FieldLabel htmlFor="m-label">Add a custom label</FieldLabel>
              <Input id="m-label" name="label" required minLength={2} maxLength={60} />
            </Field>
            <Button type="submit" disabled={labelPending}>{labelPending ? "Saving…" : "Save label"}</Button>
          </form>
          <ul className="mt-4 flex flex-wrap gap-2">
            {mistakeLabels.map((mistake) => (
              <li key={mistake.id} className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-sm">
                <span className="text-foreground">{mistake.label}</span>
                <button
                  type="button"
                  aria-label={`Remove mistake label ${mistake.label}`}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    void (async () => {
                      const result = await archiveMistakeLabelAction(mistake.id);
                      if (result.ok) {
                        toast.success("Label removed from pickers.");
                        router.refresh();
                      } else {
                        toast.error(result.error.message);
                      }
                    })();
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
