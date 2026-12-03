"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { forgotPasswordAction } from "@/modules/auth/actions";
import { idleFormState } from "@/types/actions";

/**
 * Password-reset request form. The server action applies rate limiting and
 * responds uniformly whether or not the account exists (no enumeration).
 * When email delivery is not configured and the app is not in production,
 * the response says so honestly — it never pretends an email was sent.
 */
export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(forgotPasswordAction, idleFormState);

  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.status === "success" && state.message ? (
        <div role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          <p>{state.message}</p>
          {state.devLink ? (
            <p className="mt-2 rounded-md bg-background/60 px-2.5 py-1.5 font-mono text-xs break-all">
              <a href={state.devLink} className="font-medium text-primary underline underline-offset-2">
                Open reset link (development fallback)
              </a>
            </p>
          ) : null}
        </div>
      ) : null}
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <Field data-invalid={state.fieldErrors?.email?.[0] ? "" : undefined}>
        <FieldLabel htmlFor="reset-email">Email</FieldLabel>
        <Input
          id="reset-email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={Boolean(state.fieldErrors?.email?.[0])}
          required
        />
        <FieldError>{state.fieldErrors?.email?.[0]}</FieldError>
      </Field>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}
