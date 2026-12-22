"use client";

import { useActionState } from "react";
import { CheckCircle2, Circle, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setCourseStatusAction } from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";

export type PublishChecklistItem = { key: string; label: string; ok: boolean; detail?: string };

/** Publish / review / archive workflow — server-validated transitions + checklist. */
export function StatusActions({
  courseId,
  status,
  checklist = [],
}: {
  courseId: string;
  status: string;
  checklist?: PublishChecklistItem[];
}) {
  const [state, formAction, pending] = useActionState(setCourseStatusAction, idleFormState);
  const ready = checklist.length === 0 ? true : checklist.every((i) => i.ok);

  return (
    <div className="space-y-4">
      {checklist.length > 0 ? (
        <div className="rounded-lg border border-border bg-background/40 p-3">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {ready ? <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" /> : <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />}
            Publish checklist
          </p>
          <ul className="space-y-1.5">
            {checklist.map((item) => (
              <li key={item.key} className="flex items-start gap-2 text-xs">
                {item.ok ? (
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <Circle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span className={item.ok ? "text-muted-foreground" : "text-foreground"}>
                  {item.label}
                  {item.detail ? <span className="text-muted-foreground"> — {item.detail}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <form action={formAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="courseId" value={courseId} />
        {state.message ? (
          <p
            role={state.status === "error" ? "alert" : "status"}
            className={`w-full rounded-md px-3 py-2 text-xs ${state.status === "error" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}
          >
            {state.message}
          </p>
        ) : null}

        {status === "DRAFT" ? (
          <Button type="submit" size="sm" variant="outline" name="status" value="IN_REVIEW" disabled={pending}>
            {pending ? "Working…" : "Submit for review"}
          </Button>
        ) : null}

        {status !== "PUBLISHED" ? (
          <Button type="submit" size="sm" name="status" value="PUBLISHED" disabled={pending || !ready}>
            {pending ? "Working…" : "Publish"}
          </Button>
        ) : (
          <Button type="submit" size="sm" variant="outline" name="status" value="IN_REVIEW" disabled={pending}>
            {pending ? "Working…" : "Unpublish (to review)"}
          </Button>
        )}

        {status !== "DRAFT" ? (
          <Button type="submit" size="sm" variant="ghost" name="status" value="DRAFT" disabled={pending}>
            Back to draft
          </Button>
        ) : null}

        {status !== "ARCHIVED" ? (
          <Button type="submit" size="sm" variant="ghost" name="status" value="ARCHIVED" disabled={pending}>
            Archive
          </Button>
        ) : (
          <Button type="submit" size="sm" variant="outline" name="status" value="DRAFT" disabled={pending}>
            Restore to draft
          </Button>
        )}
      </form>

      <p className="text-xs text-muted-foreground">
        State: <span className="font-medium text-foreground">{status}</span>. Publishing is server-validated and snapshots the curriculum revision. Existing enrollments/progress are preserved.
      </p>
    </div>
  );
}
