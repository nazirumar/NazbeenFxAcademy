"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { deleteGoalAction, saveGoalAction, setGoalStatusAction } from "@/modules/ai-journal/actions";
import { idleFormState } from "@/types/actions";

const textareaClass =
  "min-h-16 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

/** Improvement plans: create/edit/complete/pause/archive/delete. */
export function GoalForms({
  goals,
  suggestedStart,
}: {
  goals: {
    id: string;
    title: string;
    description: string | null;
    startDate: string;
    targetDate: string | null;
    objective: string;
    completionCriteria: string;
    status: string;
    progressNotes: string | null;
  }[];
  suggestedStart: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(saveGoalAction, idleFormState);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = editingId ? goals.find((goal) => goal.id === editingId) ?? null : null;

  const setStatus = (goalId: string, status: "ACTIVE" | "PAUSED" | "COMPLETED" | "ARCHIVED", label: string) => {
    void (async () => {
      const result = await setGoalStatusAction(goalId, status);
      if (result.ok) {
        toast.success(label);
        setStatusMessage(null);
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    })();
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">{editingId ? "Edit improvement plan" : "Create an improvement plan"}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Educational suggestions you control — never guarantees of performance. Examples: record complete reasoning for 20 trades; follow your max-risk rule for 20 consecutive trades; complete four weekly reviews.
          </p>
          <form action={action} className="mt-3 space-y-4">
            {state.status === "error" ? (
              <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{state.message}</p>
            ) : null}
            {state.status === "success" ? (
              <p className="rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">{state.message}</p>
            ) : null}
            <input type="hidden" name="goalId" value={editingId ?? ""} />
            <div className="grid gap-4 sm:grid-cols-2" key={editingId ?? "new"}>
              <Field>
                <FieldLabel htmlFor="g-title">Title</FieldLabel>
                <Input id="g-title" name="title" required minLength={3} maxLength={120} placeholder="Follow my max-risk rule for 20 trades" defaultValue={editing?.title ?? ""} />
              </Field>
              <Field>
                <FieldLabel htmlFor="g-objective">Measurable objective</FieldLabel>
                <Input id="g-objective" name="objective" required maxLength={500} placeholder="20 consecutive trades within my planned risk" defaultValue={editing?.objective ?? ""} />
              </Field>
            </div>
            <Field key={`c-${editingId ?? "new"}`}>
              <FieldLabel htmlFor="g-criteria">Completion criteria</FieldLabel>
              <Input id="g-criteria" name="completionCriteria" required maxLength={500} placeholder="20 trades recorded with risk <= planned risk" defaultValue={editing?.completionCriteria ?? ""} />
            </Field>
            <Field key={`d-${editingId ?? "new"}`}>
              <FieldLabel htmlFor="g-description">Description (optional)</FieldLabel>
              <textarea id="g-description" name="description" className={textareaClass} defaultValue={editing?.description ?? ""} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3" key={`dt-${editingId ?? "new"}`}>
              <Field>
                <FieldLabel htmlFor="g-start">Start date</FieldLabel>
                <Input id="g-start" name="startDate" type="date" defaultValue={editing?.startDate ?? suggestedStart} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="g-target">Target date (optional)</FieldLabel>
                <Input id="g-target" name="targetDate" type="date" defaultValue={editing?.targetDate ?? ""} />
              </Field>
              <Field>
                <FieldLabel htmlFor="g-notes">Progress notes (optional)</FieldLabel>
                <Input id="g-notes" name="progressNotes" maxLength={2000} defaultValue={editing?.progressNotes ?? ""} />
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>{pending ? "Saving…" : editingId ? "Save changes" : "Create plan"}</Button>
              {editingId ? (
                <Button type="button" variant="outline" onClick={() => setEditingId(null)}>Cancel edit</Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {goals.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            No improvement plans yet. Generate insights first — every plan should be supported by recorded evidence, not guesses.
          </p>
        ) : (
          goals.map((goal) => (
            <Card key={goal.id}>
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{goal.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {goal.startDate}{goal.targetDate ? ` → ${goal.targetDate}` : ""} · {goal.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {goal.status === "ACTIVE" ? (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setStatus(goal.id, "COMPLETED", "Plan marked completed.")}>Complete</Button>
                        <Button size="sm" variant="outline" onClick={() => setStatus(goal.id, "PAUSED", "Plan paused.")}>Pause</Button>
                      </>
                    ) : null}
                    {goal.status === "PAUSED" ? (
                      <Button size="sm" variant="outline" onClick={() => setStatus(goal.id, "ACTIVE", "Plan resumed.")}>Resume</Button>
                    ) : null}
                    <Button size="sm" variant="outline" onClick={() => { setEditingId(goal.id); setStatusMessage("Editing this plan — the form above is pre-filled."); }}>Edit</Button>
                    <Button size="sm" variant="outline" onClick={() => setStatus(goal.id, "ARCHIVED", "Plan archived.")}>Archive</Button>
                    <ConfirmDialog
                      trigger={<Button size="sm" variant="destructive">Delete</Button>}
                      title="Delete this plan?"
                      description="The improvement plan is permanently removed."
                      confirmLabel="Delete plan"
                      destructive
                      onConfirm={async () => {
                        const result = await deleteGoalAction(goal.id);
                        if (result.ok) {
                          toast.success("Plan deleted.");
                          router.refresh();
                        } else {
                          toast.error(result.error.message);
                        }
                        return { ok: result.ok };
                      }}
                    />
                  </div>
                </div>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Objective</dt><dd>{goal.objective}</dd></div>
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Completion criteria</dt><dd>{goal.completionCriteria}</dd></div>
                  {goal.description ? <div className="sm:col-span-2"><dt className="text-xs uppercase tracking-wide text-muted-foreground">Description</dt><dd className="whitespace-pre-line">{goal.description}</dd></div> : null}
                  {goal.progressNotes ? <div className="sm:col-span-2"><dt className="text-xs uppercase tracking-wide text-muted-foreground">Progress notes</dt><dd className="whitespace-pre-line">{goal.progressNotes}</dd></div> : null}
                </dl>
              </CardContent>
            </Card>
          ))
        )}
        {statusMessage ? <p role="status" className="rounded-lg border border-border bg-secondary/60 px-4 py-2 text-xs text-muted-foreground">{statusMessage}</p> : null}
      </div>
    </div>
  );
}
