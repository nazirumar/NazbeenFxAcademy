"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Shared client-side primitives for the trading tools: result panels,
 * validation error display, and the saved-preset controls (server-owned —
 * presets live in the database and are scoped to the signed-in user).
 */

/** Strips empty-string fields so saved presets validate against the engines' schemas. */
export function compactForm(form: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(form).filter(([, value]) => value !== "" && value !== undefined));
}

export interface CalculatorPreset {
  id: string;
  name: string;
  calculatorType: string;
  settings: Record<string, unknown>;
  updatedAt: string;
}

export function usePresets(calculatorType: string, authenticated: boolean) {
  const [presets, setPresets] = useState<CalculatorPreset[]>([]);

  const refresh = useCallback(async () => {
    if (!authenticated) return;
    const response = await fetch(`/api/tools/presets?calculatorType=${calculatorType}`);
    const body = (await response.json()) as { ok: boolean; data?: { presets: CalculatorPreset[] } };
    if (body.ok && body.data) setPresets(body.data.presets);
  }, [authenticated, calculatorType]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Yield first so the initial render is never interleaved with a fetch.
      await Promise.resolve();
      if (!cancelled) await refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const save = useCallback(
    async (name: string, settings: Record<string, unknown>): Promise<boolean> => {
      const response = await fetch("/api/tools/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, calculatorType, settings }),
      });
      const body = (await response.json()) as { ok: boolean; error?: { message: string } };
      if (!body.ok) {
        toast.error(body.error?.message ?? "The preset could not be saved.");
        return false;
      }
      toast.success("Preset saved.");
      await refresh();
      return true;
    },
    [calculatorType, refresh],
  );

  const load = useCallback(async (id: string): Promise<CalculatorPreset | null> => {
    const response = await fetch(`/api/tools/presets/${id}`);
    const body = (await response.json()) as { ok: boolean; data?: { preset: CalculatorPreset } };
    if (!body.ok || !body.data) {
      toast.error("The preset could not be loaded.");
      return null;
    }
    return body.data.preset;
  }, []);

  const remove = useCallback(
    async (id: string): Promise<void> => {
      const response = await fetch(`/api/tools/presets/${id}`, { method: "DELETE" });
      const body = (await response.json()) as { ok: boolean; error?: { message: string } };
      if (!body.ok) {
        toast.error(body.error?.message ?? "The preset could not be deleted.");
        return;
      }
      await refresh();
    },
    [refresh],
  );

  return { presets, save, load, remove, refresh };
}

export function PresetControls({
  presets,
  authenticated,
  onApply,
  onDelete,
  onSave,
  saveEnabled,
}: {
  presets: CalculatorPreset[];
  authenticated: boolean;
  onApply: (settings: Record<string, unknown>) => void;
  onDelete: (id: string) => void;
  onSave: (name: string) => void;
  saveEnabled: boolean;
}) {
  const [name, setName] = useState("");

  if (!authenticated) {
    return (
      <p className="text-xs text-muted-foreground">
        Sign in to save your own calculator presets (stored with your account, visible only to you).
      </p>
    );
  }

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Saved presets</p>
      {presets.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <li key={preset.id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs">
              <button
                type="button"
                className="font-medium text-foreground underline-offset-4 hover:underline"
                onClick={() => {
                  void onApply(preset.settings);
                }}
              >
                {preset.name}
              </button>
              <button
                type="button"
                aria-label={`Delete preset ${preset.name}`}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => onDelete(preset.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No presets saved yet.</p>
      )}
      {saveEnabled ? (
        <div className="flex max-w-sm items-end gap-2">
          <Field className="flex-1">
            <FieldLabel htmlFor="preset-name">Save current inputs as preset</FieldLabel>
            <Input
              id="preset-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. NGN 2% swing"
              maxLength={60}
            />
          </Field>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={name.trim().length < 2}
            onClick={() => {
              onSave(name.trim());
              setName("");
            }}
          >
            Save
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function ResultRow({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 py-2 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={emphasis ? "text-lg font-semibold tabular-nums text-primary" : "text-sm font-medium tabular-nums text-foreground"}>
        {value}
      </dd>
    </div>
  );
}

export function FormulaNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-secondary/40 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
      {children}
    </div>
  );
}

export function ValidationError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
      {message}
    </p>
  );
}
