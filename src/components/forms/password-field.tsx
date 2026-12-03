"use client";

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

interface PasswordFieldProps {
  id: string;
  label: string;
  autoComplete?: "current-password" | "new-password";
  placeholder?: string;
  error?: string;
  hint?: string;
  /** Registers with react-hook-form when provided. */
  registration?: Record<string, unknown>;
  /** Controlled value — keeps the field populated across server-action re-renders (React 19 resets uncontrolled action-form fields). */
  value?: string;
  ariaInvalid?: boolean;
}

/** Password input with accessible show/hide toggle (shared across auth forms). */
export function PasswordField({
  id,
  label,
  autoComplete,
  placeholder,
  error,
  hint,
  registration,
  value,
  ariaInvalid,
}: PasswordFieldProps) {
  const [show, setShow] = useState(false);
  const hintId = useId();

  return (
    <Field data-invalid={error ? "" : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={ariaInvalid ?? Boolean(error)}
          aria-describedby={hint ? hintId : undefined}
          className="pr-10"
          value={value}
          {...registration}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <FieldError>{error}</FieldError>
    </Field>
  );
}
