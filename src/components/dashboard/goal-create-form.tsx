"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createGoalAction } from "@/modules/goals/actions";
import type { GoalCreateFormValues } from "@/modules/auth/schemas";
import { idleFormState } from "@/types/actions";

/**
 * Create-goal form with instant client validation and server-side
 * re-validation. Targets are education-focused (minutes/day or a date).
 */
export function GoalCreateForm() {
  const [state, formAction, pending] = useActionState(createGoalAction, idleFormState);

  const fieldError = (field: keyof GoalCreateFormValues): string | undefined =>
    state.fieldErrors?.[field]?.[0];

  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.status === "success" && state.message ? (
        <p role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          {state.message}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <Field data-invalid={fieldError("title") ? "" : undefined}>
        <FieldLabel htmlFor="goal-title">Goal</FieldLabel>
        <Input
          id="goal-title"
          name="title"
          type="text"
          placeholder="Study 30 minutes per day"
          aria-invalid={Boolean(fieldError("title"))}
          required
        />
        <FieldError>{fieldError("title")}</FieldError>
      </Field>

      <Field data-invalid={fieldError("description") ? "" : undefined}>
        <FieldLabel htmlFor="goal-description">Description (optional)</FieldLabel>
        <Textarea
          id="goal-description"
          name="description"
          rows={2}
          placeholder="What does consistent practice look like for this goal?"
          aria-invalid={Boolean(fieldError("description"))}
        />
        <FieldError>{fieldError("description")}</FieldError>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={fieldError("targetMinutesPerDay") ? "" : undefined}>
          <FieldLabel htmlFor="goal-minutes">Daily target in minutes (optional)</FieldLabel>
          <Input
            id="goal-minutes"
            name="targetMinutesPerDay"
            type="number"
            min={5}
            max={480}
            step={5}
            placeholder="30"
            aria-invalid={Boolean(fieldError("targetMinutesPerDay"))}
          />
          <FieldError>{fieldError("targetMinutesPerDay")}</FieldError>
        </Field>
        <Field data-invalid={fieldError("targetDate") ? "" : undefined}>
          <FieldLabel htmlFor="goal-date">Target date (optional)</FieldLabel>
          <Input
            id="goal-date"
            name="targetDate"
            type="date"
            aria-invalid={Boolean(fieldError("targetDate"))}
          />
          <FieldError>{fieldError("targetDate")}</FieldError>
        </Field>
      </div>

      <p className="text-xs text-muted-foreground">
        Goals track learning consistency and process — never trading results or profits.
      </p>

      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create goal"}
      </Button>
    </form>
  );
}
