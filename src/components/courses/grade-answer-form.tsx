"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { gradeAnswerAction } from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";

/** Instructor grading of one SHORT_ANSWER answer (score re-computed server-side). */
export function GradeAnswerForm({ answerId, maxPoints }: { answerId: string; maxPoints: number }) {
  const [state, formAction, pending] = useActionState(gradeAnswerAction, idleFormState);

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="answerId" value={answerId} />
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={`w-full text-xs ${state.status === "error" ? "text-destructive" : "text-success"}`}>
          {state.message}
        </p>
      ) : null}
      <label htmlFor={`grade-${answerId}`} className="text-xs text-muted-foreground">
        Points (0–{maxPoints})
        <Input
          id={`grade-${answerId}`}
          name="pointsAwarded"
          type="number"
          min={0}
          max={maxPoints}
          step="0.5"
          defaultValue={maxPoints}
          className="mt-1 w-24"
        />
      </label>
      <label htmlFor={`correct-${answerId}`} className="flex items-center gap-2 pb-2 text-xs text-muted-foreground">
        <input id={`correct-${answerId}`} type="checkbox" name="isCorrect" defaultChecked className="size-4 accent-success" />
        counts as correct
      </label>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Submit grade"}
      </Button>
      <FieldError>{state.fieldErrors?.pointsAwarded?.[0]}</FieldError>
    </form>
  );
}
