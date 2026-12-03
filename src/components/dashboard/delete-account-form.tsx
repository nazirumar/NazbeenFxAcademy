"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/forms/password-field";
import { deleteAccountAction } from "@/modules/auth/account-actions";
import { idleFormState } from "@/types/actions";

/**
 * Account deletion: password re-authentication + typing "DELETE". The server
 * action re-verifies everything and requires a verified email — this form
 * only collects the confirmation inputs.
 */
export function DeleteAccountForm({ emailVerified }: { emailVerified: boolean }) {
  const [state, formAction, pending] = useActionState(deleteAccountAction, idleFormState);

  if (!emailVerified) {
    return (
      <p className="text-sm text-muted-foreground">
        Verify your email address first — deletion is a sensitive action and is only available to
        verified accounts (use the banner above).
      </p>
    );
  }

  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <PasswordField
        id="delete-password"
        label="Confirm with your password"
        autoComplete="current-password"
        error={state.fieldErrors?.password?.[0]}
        ariaInvalid={Boolean(state.fieldErrors?.password?.[0])}
      />

      <Field data-invalid={state.fieldErrors?.confirmText?.[0] ? "" : undefined}>
        <FieldLabel htmlFor="delete-confirm">Type DELETE to confirm</FieldLabel>
        <Input
          id="delete-confirm"
          name="confirmText"
          type="text"
          autoComplete="off"
          aria-invalid={Boolean(state.fieldErrors?.confirmText?.[0])}
        />
        <FieldError>{state.fieldErrors?.confirmText?.[0]}</FieldError>
      </Field>

      <Button type="submit" variant="destructive" disabled={pending}>
        {pending ? "Deleting…" : "Permanently delete my account"}
      </Button>
      <p className="text-xs text-muted-foreground">
        This removes your profile, goals, notifications and all learning records immediately. This
        action cannot be undone.
      </p>
    </form>
  );
}
