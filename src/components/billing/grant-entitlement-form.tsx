"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminGrantEntitlementAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

export function GrantEntitlementForm({
  features,
}: {
  features: { key: string; label: string; implemented: boolean }[];
}) {
  const [state, formAction, pending] = useActionState(adminGrantEntitlementAction, idleFormState);
  return (
    <form action={formAction} className="space-y-3">
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={`text-xs ${state.status === "error" ? "text-destructive" : "text-success"}`}>
          {state.message}
        </p>
      ) : null}
      <Field>
        <FieldLabel htmlFor="grant-email">Account email</FieldLabel>
        <Input id="grant-email" name="email" type="email" required />
        <FieldError>{state.fieldErrors?.email?.[0]}</FieldError>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="grant-feature">Feature</FieldLabel>
          <select id="grant-feature" name="feature" className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            {features.map((feature) => (
              <option key={feature.key} value={feature.key} disabled={!feature.implemented}>
                {feature.label}{feature.implemented ? "" : " (not implemented)"}
              </option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="grant-days">Days</FieldLabel>
          <Input id="grant-days" name="days" type="number" min={1} max={3650} defaultValue={30} />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="grant-reason">Reason (required, audited)</FieldLabel>
        <Input id="grant-reason" name="reason" required />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Granting…" : "Grant entitlement"}</Button>
    </form>
  );
}
