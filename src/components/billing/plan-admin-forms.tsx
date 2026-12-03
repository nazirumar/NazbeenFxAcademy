"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminUpdatePlanPriceAction, adminUpdatePlanStatusAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

export function PlanPriceForm({ planId, amountMinor }: { planId: string; amountMinor: number }) {
  const [state, formAction, pending] = useActionState(adminUpdatePlanPriceAction, idleFormState);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="planId" value={planId} />
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={`w-full text-xs ${state.status === "error" ? "text-destructive" : "text-success"}`}>
          {state.message}
        </p>
      ) : null}
      <div>
        <FieldLabel htmlFor={`price-${planId}`}>Price (₦ major units)</FieldLabel>
        <Input id={`price-${planId}`} name="amount" defaultValue={amountMinor > 0 ? (amountMinor / 100).toString() : ""} className="mt-1 w-36" />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Saving…" : "Set price"}
      </Button>
      <FieldError>{state.fieldErrors?.amount?.[0]}</FieldError>
    </form>
  );
}

export function PlanStatusForm({ planId, status }: { planId: string; status: string }) {
  const [state, formAction, pending] = useActionState(adminUpdatePlanStatusAction, idleFormState);
  const next = status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="status" value={next} />
      {state.message ? <span className="text-xs text-destructive">{state.message}</span> : null}
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>
        {pending ? "Working…" : next === "ACTIVE" ? "Activate plan" : "Deactivate plan"}
      </Button>
    </form>
  );
}
