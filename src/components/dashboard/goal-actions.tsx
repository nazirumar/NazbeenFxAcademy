"use client";

import { useActionState } from "react";
import { CircleCheck, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteGoalAction, updateGoalAction } from "@/modules/goals/actions";
import { idleFormState } from "@/types/actions";

/**
 * Per-goal action row: mark complete, reopen, delete. Uses plain form
 * submissions (server actions), so the buttons work without client state.
 */
export function GoalActions({ goalId, status }: { goalId: string; status: string }) {
  const [updateState, updateAction, updating] = useActionState(updateGoalAction, idleFormState);
  const [deleteState, deleteAction, deleting] = useActionState(deleteGoalAction, idleFormState);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "ACTIVE" ? (
        <form action={updateAction}>
          <input type="hidden" name="goalId" value={goalId} />
          <input type="hidden" name="intent" value="complete" />
          <Button type="submit" variant="outline" size="sm" disabled={updating}>
            <CircleCheck className="size-3.5" aria-hidden="true" />
            Mark complete
          </Button>
        </form>
      ) : null}
      {status === "COMPLETED" ? (
        <form action={updateAction}>
          <input type="hidden" name="goalId" value={goalId} />
          <input type="hidden" name="intent" value="reopen" />
          <Button type="submit" variant="outline" size="sm" disabled={updating}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reopen
          </Button>
        </form>
      ) : null}
      {status === "ACTIVE" || status === "COMPLETED" ? (
        <form action={updateAction}>
          <input type="hidden" name="goalId" value={goalId} />
          <input type="hidden" name="intent" value="archive" />
          <Button type="submit" variant="ghost" size="sm" disabled={updating}>
            Archive
          </Button>
        </form>
      ) : null}
      {status === "ARCHIVED" ? (
        <form action={updateAction}>
          <input type="hidden" name="goalId" value={goalId} />
          <input type="hidden" name="intent" value="reopen" />
          <Button type="submit" variant="outline" size="sm" disabled={updating}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Restore
          </Button>
        </form>
      ) : null}
      <form action={deleteAction}>
        <input type="hidden" name="goalId" value={goalId} />
        <Button type="submit" variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={deleting}>
          <Trash2 className="size-3.5" aria-hidden="true" />
          Delete
        </Button>
      </form>
      {(updateState.status === "error" && updateState.message) ||
      (deleteState.status === "error" && deleteState.message) ? (
        <p role="alert" className="w-full text-xs text-destructive">
          {updateState.status === "error" ? updateState.message : deleteState.message}
        </p>
      ) : null}
    </div>
  );
}
