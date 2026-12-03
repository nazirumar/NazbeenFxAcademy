"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { adminCreatePlanAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

export function PlanCreateForm({
  features,
}: {
  features: { key: string; label: string; implemented: boolean }[];
}) {
  const [state, formAction, pending] = useActionState(adminCreatePlanAction, idleFormState);
  return (
    <form action={formAction} className="space-y-4">
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={`text-xs ${state.status === "error" ? "text-destructive" : "text-success"}`}>
          {state.message}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="plan-name">Name</FieldLabel>
          <Input id="plan-name" name="name" required />
        </Field>
        <Field>
          <FieldLabel htmlFor="plan-slug">Slug (optional — derived from name)</FieldLabel>
          <Input id="plan-slug" name="slug" />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="plan-desc">Description</FieldLabel>
        <Textarea id="plan-desc" name="description" rows={3} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="plan-interval">Billing interval</FieldLabel>
          <select id="plan-interval" name="interval" defaultValue="MONTHLY" className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            <option value="MONTHLY">Monthly</option>
            <option value="QUARTERLY">Quarterly</option>
            <option value="YEARLY">Yearly</option>
            <option value="ONE_TIME">One-time</option>
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="plan-amount">Amount in ₦ (leave empty for &quot;price to be announced&quot;)</FieldLabel>
          <Input id="plan-amount" name="amount" placeholder="12500" />
          <FieldError>{state.fieldErrors?.amount?.[0]}</FieldError>
        </Field>
      </div>
      <Field>
        <FieldLabel>Status</FieldLabel>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <input id="plan-status" type="checkbox" name="status" value="ACTIVE" defaultChecked className="size-4 accent-primary" />
          <label htmlFor="plan-status">Active (visible on /pricing)</label>
        </div>
      </Field>
      <Field>
        <FieldLabel>Features (entitlements granted after verified payment)</FieldLabel>
        <div className="space-y-1.5 text-sm text-muted-foreground">
          {features.map((feature) => (
            <label key={feature.key} className="flex items-center gap-2">
              <input type="checkbox" name="features" value={feature.key} className="size-4 accent-primary" disabled={!feature.implemented} />
              {feature.label}{feature.implemented ? "" : " (not implemented)"}
            </label>
          ))}
        </div>
      </Field>
      <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create plan"}</Button>
    </form>
  );
}
