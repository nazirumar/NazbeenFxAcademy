"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { saveTutorPreferencesAction } from "@/modules/tutor/actions";
import { idleFormState } from "@/types/actions";

/** Tutor preferences: level, answer style, language. */
export function PreferencesForm({ level, answerStyle, language }: { level: string; answerStyle: string; language: string }) {
  const [state, action, pending] = useActionState(saveTutorPreferencesAction, idleFormState);
  const selectClass = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground";
  return (
    <form action={action} className="space-y-4">
      {state.status === "error" ? <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{state.message}</p> : null}
      {state.status === "success" ? <p className="rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">{state.message}</p> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="pref-level">Learning level</FieldLabel>
          <select id="pref-level" name="level" defaultValue={level} className={selectClass}>
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="pref-style">Answer style</FieldLabel>
          <select id="pref-style" name="answerStyle" defaultValue={answerStyle} className={selectClass}>
            <option value="CONCISE">Concise</option>
            <option value="DETAILED">Detailed</option>
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="pref-language">Language</FieldLabel>
          <select id="pref-language" name="language" defaultValue={language} className={selectClass}>
            <option value="EN">English</option>
            <option value="HA">Hausa (best effort — not promised perfect)</option>
          </select>
        </Field>
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</Button>
    </form>
  );
}
