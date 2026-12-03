"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { adminReconcilePaymentAction, adminRequestRefundAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

export function PaymentAdminActions({
  paymentId,
  status,
  refunds,
}: {
  paymentId: string;
  status: string;
  refunds: { id: string; amountMinor: number; status: string; reason: string }[];
}) {
  const [reconcileState, reconcileAction, reconciling] = useActionState(adminReconcilePaymentAction, idleFormState);
  const [refundState, refundAction, refunding] = useActionState(adminRequestRefundAction, idleFormState);
  const refundable = ["SUCCESS", "PARTIALLY_REFUNDED"].includes(status);

  return (
    <div className="space-y-5">
      <form action={reconcileAction} className="space-y-2">
        <input type="hidden" name="paymentId" value={paymentId} />
        {reconcileState.message ? (
          <p role={reconcileState.status === "error" ? "alert" : "status"} className={`text-xs ${reconcileState.status === "error" ? "text-destructive" : "text-success"}`}>
            {reconcileState.message}
          </p>
        ) : null}
        <Button type="submit" size="sm" variant="outline" disabled={reconciling}>
          {reconciling ? "Reconciling…" : "Re-verify with provider"}
        </Button>
      </form>

      {refundable ? (
        <form action={refundAction} className="space-y-3 border-t border-border pt-4">
          <input type="hidden" name="paymentId" value={paymentId} />
          {refundState.message ? (
            <p role={refundState.status === "error" ? "alert" : "status"} className={`text-xs ${refundState.status === "error" ? "text-destructive" : "text-success"}`}>
              {refundState.message}
            </p>
          ) : null}
          <Field>
            <FieldLabel htmlFor={`refund-amount-${paymentId}`}>Refund amount in ₦ (empty = full remainder)</FieldLabel>
            <Input id={`refund-amount-${paymentId}`} name="amount" placeholder="5000" />
            <FieldError>{refundState.fieldErrors?.amount?.[0]}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor={`refund-reason-${paymentId}`}>Reason (required, audited)</FieldLabel>
            <Textarea id={`refund-reason-${paymentId}`} name="reason" rows={2} required />
          </Field>
          <Button type="submit" size="sm" variant="destructive" disabled={refunding}>
            {refunding ? "Requesting…" : "Request refund"}
          </Button>
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">Refunds apply to verified successful payments only.</p>
      )}

      {refunds.length > 0 ? (
        <div className="border-t border-border pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Refunds</p>
          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
            {refunds.map((refund) => (
              <li key={refund.id}>
                {refund.status} · {refund.amountMinor} minor units · {refund.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
