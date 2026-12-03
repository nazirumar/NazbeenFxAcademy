"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { setCourseStatusAction } from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";

/** Publish / unpublish / send to review — server-validated status transitions. */
export function StatusActions({ courseId, status }: { courseId: string; status: string }) {
  const [state, formAction, pending] = useActionState(setCourseStatusAction, idleFormState);

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="courseId" value={courseId} />
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={`w-full text-xs ${state.status === "error" ? "text-destructive" : "text-foreground"}`}>
          {state.message}
        </p>
      ) : null}
      {status !== "PUBLISHED" ? (
        <Button type="submit" size="sm" name="status" value="PUBLISHED" disabled={pending}>
          {pending ? "Working…" : "Publish"}
        </Button>
      ) : (
        <Button type="submit" size="sm" variant="outline" name="status" value="IN_REVIEW" disabled={pending}>
          Unpublish (IN_REVIEW)
        </Button>
      )}
      {status !== "DRAFT" ? (
        <Button type="submit" size="sm" variant="ghost" name="status" value="DRAFT" disabled={pending}>
          Back to draft
        </Button>
      ) : null}
    </form>
  );
}
