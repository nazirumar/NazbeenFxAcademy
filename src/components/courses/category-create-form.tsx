"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createCategoryAction } from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";

export function CategoryCreateForm() {
  const [state, formAction, pending] = useActionState(createCategoryAction, idleFormState);
  return (
    <form action={formAction} className="space-y-3">
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={`text-xs ${state.status === "error" ? "text-destructive" : "text-success"}`}>
          {state.message}
        </p>
      ) : null}
      <Field>
        <FieldLabel htmlFor="category-name">Name</FieldLabel>
        <Input id="category-name" name="name" required />
        <FieldError>{state.fieldErrors?.name?.[0]}</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="category-desc">Description</FieldLabel>
        <Textarea id="category-desc" name="description" rows={2} />
      </Field>
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Creating…" : "Create category"}</Button>
    </form>
  );
}
