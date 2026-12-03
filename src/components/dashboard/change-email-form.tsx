"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/forms/password-field";
import { changeEmailAction } from "@/modules/auth/account-actions";
import { idleFormState } from "@/types/actions";

/** Email-change request: re-auth + confirmation link to the NEW address. */
export function ChangeEmailForm({ currentEmail }: { currentEmail: string }) {
  const [state, formAction, pending] = useActionState(changeEmailAction, idleFormState);

  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.status === "success" && state.message ? (
        <p role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          {state.message}
          {state.devLink ? (
            <>
              {" "}
              <a href={state.devLink} className="font-medium text-primary underline underline-offset-2">
                Open confirmation link (development fallback)
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">Current email: {currentEmail}</p>

      <Field data-invalid={state.fieldErrors?.newEmail?.[0] ? "" : undefined}>
        <FieldLabel htmlFor="change-email-new">New email</FieldLabel>
        <Input
          id="change-email-new"
          name="newEmail"
          type="email"
          autoComplete="email"
          aria-invalid={Boolean(state.fieldErrors?.newEmail?.[0])}
        />
        <FieldError>{state.fieldErrors?.newEmail?.[0]}</FieldError>
      </Field>

      <PasswordField
        id="change-email-password"
        label="Current password"
        autoComplete="current-password"
        error={state.fieldErrors?.currentPassword?.[0]}
        registration={{}}
        ariaInvalid={Boolean(state.fieldErrors?.currentPassword?.[0])}
      />

      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Preparing…" : "Send confirmation link"}
      </Button>
      <p className="text-xs text-muted-foreground">
        The change applies only after you open the link sent to the new address (valid 24 h, single use).
      </p>
    </form>
  );
}
