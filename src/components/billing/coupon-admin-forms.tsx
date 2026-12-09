"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { adminCreateCouponAction, adminUpdateCouponStatusAction } from "@/modules/billing/actions";
import { idleFormState } from "@/types/actions";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export function CouponCreateForm({
  plans,
}: {
  plans: readonly { slug: string; name: string; interval: string }[];
}) {
  const [state, formAction, pending] = useActionState(adminCreateCouponAction, idleFormState);
  return (
    <form action={formAction} className="space-y-4">
      {state.message ? (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={`text-sm ${state.status === "error" ? "text-destructive" : "text-success"}`}
        >
          {state.message}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="coupon-code">Code</FieldLabel>
          <Input
            id="coupon-code"
            name="code"
            placeholder="LAUNCH20"
            className="mt-1 font-mono uppercase"
            maxLength={32}
            required
          />
        </div>
        <div>
          <FieldLabel htmlFor="coupon-kind">Discount type</FieldLabel>
          <select
            id="coupon-kind"
            name="kind"
            className={`mt-1 ${selectClass}`}
            defaultValue="PERCENT"
          >
            <option value="PERCENT">Percent off</option>
            <option value="FIXED">Fixed amount (₦)</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="coupon-percent">Percent off (1–99)</FieldLabel>
          <Input
            id="coupon-percent"
            name="percentOff"
            type="number"
            min={1}
            max={99}
            className="mt-1"
          />
        </div>
        <div>
          <FieldLabel htmlFor="coupon-amount">Fixed amount off (₦)</FieldLabel>
          <Input
            id="coupon-amount"
            name="amountOff"
            inputMode="decimal"
            placeholder="2500"
            className="mt-1"
          />
        </div>
        <div>
          <FieldLabel htmlFor="coupon-max">Total redemptions (blank = unlimited)</FieldLabel>
          <Input id="coupon-max" name="maxRedemptions" type="number" min={1} className="mt-1" />
        </div>
        <div>
          <FieldLabel htmlFor="coupon-per-user">Redemptions per account</FieldLabel>
          <Input
            id="coupon-per-user"
            name="maxRedemptionsPerUser"
            type="number"
            min={1}
            max={1000}
            defaultValue={1}
            className="mt-1"
          />
        </div>
        <div>
          <FieldLabel htmlFor="coupon-starts">Starts (optional)</FieldLabel>
          <Input id="coupon-starts" name="startsAt" type="datetime-local" className="mt-1" />
        </div>
        <div>
          <FieldLabel htmlFor="coupon-ends">Ends (optional)</FieldLabel>
          <Input id="coupon-ends" name="endsAt" type="datetime-local" className="mt-1" />
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="coupon-description">Description (shown at checkout)</FieldLabel>
        <Textarea
          id="coupon-description"
          name="description"
          rows={2}
          maxLength={280}
          className="mt-1"
        />
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-foreground">Applies to</legend>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Leave every box unchecked to allow all public plans.
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {plans.map((plan) => (
            <label key={plan.slug} className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                name="planSlugs"
                value={plan.slug}
                className="size-4 rounded border-border"
              />
              {plan.name}{" "}
              <span className="text-xs text-muted-foreground">({plan.interval.toLowerCase()})</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create coupon"}
      </Button>
    </form>
  );
}

export function CouponStatusForm({
  couponId,
  code,
  status,
}: {
  couponId: string;
  code: string;
  status: string;
}) {
  const [state, formAction, pending] = useActionState(adminUpdateCouponStatusAction, idleFormState);
  const next = status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="couponId" value={couponId} />
      <input type="hidden" name="status" value={next} />
      {state.message ? (
        <span
          className={`text-xs ${state.status === "error" ? "text-destructive" : "text-success"}`}
        >
          {state.message}
        </span>
      ) : null}
      <Button
        type="submit"
        size="sm"
        variant="ghost"
        disabled={pending}
        aria-label={`${next === "ACTIVE" ? "Activate" : "Deactivate"} ${code}`}
      >
        {pending ? "Working…" : next === "ACTIVE" ? "Activate" : "Deactivate"}
      </Button>
    </form>
  );
}
