"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { deleteSetupAction, deleteStrategyAction, saveSetupAction, saveStrategyAction } from "@/modules/journal/actions";
import { idleFormState } from "@/types/actions";

const selectClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";
const textareaClass =
  "min-h-16 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

const SESSION_OPTIONS = ["SYDNEY", "TOKYO", "LONDON", "NEW_YORK"];
const TF_OPTIONS = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1"];

/** Strategy create/edit + setup management (all user-owned and editable). */
export function StrategyManager({
  strategies,
  setups,
}: {
  strategies: {
    id: string;
    name: string;
    description: string | null;
    approach: string | null;
    instruments: string[];
    sessions: string[];
    timeframes: string[];
    riskRules: string | null;
    entryCriteria: string | null;
    exitCriteria: string | null;
    archived: boolean;
  }[];
  setups: { id: string; name: string; strategyId: string | null; description: string | null }[];
}) {
  const router = useRouter();
  const [createState, createAction, createPending] = useActionState(saveStrategyAction, idleFormState);
  const [setupState, setupAction, setupPending] = useActionState(saveSetupAction, idleFormState);

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Create a strategy</h2>
          <form action={createAction} className="mt-3 space-y-4">
            {createState.status === "error" ? (
              <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{createState.message}</p>
            ) : null}
            {createState.status === "success" ? (
              <p className="rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">{createState.message}</p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="s-name">Strategy name</FieldLabel>
                <Input id="s-name" name="name" required minLength={2} maxLength={60} />
              </Field>
              <Field>
                <FieldLabel htmlFor="s-approach">Trading approach (optional)</FieldLabel>
                <Input id="s-approach" name="approach" placeholder="e.g. SMC continuation" maxLength={200} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="s-description">Description (optional)</FieldLabel>
              <textarea id="s-description" name="description" className={textareaClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="s-entry">Entry criteria (optional)</FieldLabel>
                <textarea id="s-entry" name="entryCriteria" className={textareaClass} />
              </Field>
              <Field>
                <FieldLabel htmlFor="s-exit">Exit criteria (optional)</FieldLabel>
                <textarea id="s-exit" name="exitCriteria" className={textareaClass} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="s-risk">Risk rules (optional)</FieldLabel>
              <textarea id="s-risk" name="riskRules" className={textareaClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1 text-xs text-muted-foreground">
                Allowed instruments (Ctrl/Cmd-click)
                <select id="s-instruments" name="instruments" multiple className={`${selectClass} h-24`}>
                  {["EURUSD", "GBPUSD", "AUDUSD", "NZDUSD", "USDJPY", "USDCHF", "USDCAD", "XAUUSD"].map((symbol) => (
                    <option key={symbol} value={symbol}>{symbol}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Preferred sessions
                <select id="s-sessions" name="sessions" multiple className={`${selectClass} h-24`}>
                  {SESSION_OPTIONS.map((session) => <option key={session} value={session}>{session}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Preferred timeframes
                <select id="s-timeframes" name="timeframes" multiple className={`${selectClass} h-24`}>
                  {TF_OPTIONS.map((tf) => <option key={tf} value={tf}>{tf}</option>)}
                </select>
              </label>
            </div>
            <Button type="submit" disabled={createPending}>{createPending ? "Saving…" : "Create strategy"}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Your strategies</h2>
          {strategies.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No strategies yet — a strategy name never implies profitability.</p>
          ) : (
            <ul className="mt-3 space-y-4">
              {strategies.map((strategy) => (
                <li key={strategy.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-foreground">{strategy.name}</p>
                    <div className="flex items-center gap-2">
                      {strategy.archived ? <span className="text-xs text-muted-foreground">Archived</span> : null}
                      <ConfirmDialog
                        trigger={<Button size="sm" variant="outline">Archive</Button>}
                        title="Archive this strategy?"
                        description="Archived strategies stay in your history but disappear from the default pickers."
                        confirmLabel="Archive strategy"
                        onConfirm={async () => {
                          // Archive via the update action (form submit not needed).
                          const body = new FormData();
                          body.set("strategyId", strategy.id);
                          body.set("name", strategy.name);
                          body.set("description", strategy.description ?? "");
                          body.set("approach", strategy.approach ?? "");
                          body.set("riskRules", strategy.riskRules ?? "");
                          body.set("entryCriteria", strategy.entryCriteria ?? "");
                          body.set("exitCriteria", strategy.exitCriteria ?? "");
                          body.set("archived", "true");
                          for (const item of strategy.instruments) body.append("instruments", item);
                          for (const item of strategy.sessions) body.append("sessions", item);
                          for (const item of strategy.timeframes) body.append("timeframes", item);
                          const result = await saveStrategyAction(idleFormState, body);
                          if (result.status === "success") {
                            toast.success("Strategy archived.");
                            router.refresh();
                          } else {
                            toast.error(result.message ?? "The strategy could not be archived.");
                          }
                          return { ok: result.status === "success" };
                        }}
                      />
                      <ConfirmDialog
                        trigger={<Button size="sm" variant="destructive">Delete</Button>}
                        title="Delete this strategy?"
                        description="Trades keep their records but lose the strategy reference. This cannot be undone."
                        confirmLabel="Delete strategy"
                        destructive
                        onConfirm={async () => {
                          const result = await deleteStrategyAction(strategy.id);
                          if (result.ok) {
                            toast.success("Strategy deleted.");
                            router.refresh();
                          } else {
                            toast.error(result.error.message);
                          }
                          return { ok: result.ok };
                        }}
                      />
                    </div>
                  </div>
                  {strategy.description ? <p className="mt-1 text-sm text-muted-foreground">{strategy.description}</p> : null}
                  <p className="mt-2 text-xs text-muted-foreground">
                    {[strategy.approach, strategy.instruments.join(", "), strategy.sessions.join(", "), strategy.timeframes.join(", ")]
                      .filter(Boolean)
                      .join(" · ") || "No classification recorded"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Setups</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Starter SMC/ICT classifications (Liquidity Sweep, MSS, FVG, Order Block, Breaker Block, Premium/Discount, Displacement, BOS, CRT, Other) are editable and removable — their names carry no profitability implication.
          </p>
          <form action={setupAction} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            {setupState.status === "error" ? (
              <p role="alert" className="text-sm text-destructive sm:col-span-3">{setupState.message}</p>
            ) : null}
            <Field>
              <FieldLabel htmlFor="su-name">Setup name</FieldLabel>
              <Input id="su-name" name="name" required minLength={2} maxLength={60} />
            </Field>
            <Field>
              <FieldLabel htmlFor="su-strategy">Belongs to strategy (optional)</FieldLabel>
              <select id="su-strategy" name="strategyId" className={selectClass} defaultValue="">
                <option value="">Standalone</option>
                {strategies.map((strategy) => <option key={strategy.id} value={strategy.id}>{strategy.name}</option>)}
              </select>
            </Field>
            <Button type="submit" disabled={setupPending}>{setupPending ? "Saving…" : "Add setup"}</Button>
          </form>
          {setups.length > 0 ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {setups.map((setup) => (
                <li key={setup.id} className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-sm">
                  <span className="text-foreground">{setup.name}</span>
                  {setup.strategyId ? <span className="text-xs text-muted-foreground">· {strategies.find((strategy) => strategy.id === setup.strategyId)?.name ?? "linked"}</span> : null}
                  <button
                    type="button"
                    aria-label={`Delete setup ${setup.name}`}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      void (async () => {
                        const result = await deleteSetupAction(setup.id);
                        if (result.ok) {
                          toast.success("Setup removed.");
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
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
