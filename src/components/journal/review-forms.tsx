"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { deleteReviewAction, saveReviewAction } from "@/modules/journal/actions";
import { idleFormState } from "@/types/actions";

const textareaClass =
  "min-h-16 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

/** Weekly/monthly review create/edit/delete with an honest period summary. */
export function ReviewForm({
  reviews,
  accounts,
  suggestedPeriodStart,
}: {
  reviews: {
    id: string;
    periodType: string;
    periodStart: string;
    periodEnd: string;
    accountId: string | null;
    accountName: string | null;
    tradesReviewed: number;
    bestDecisions: string | null;
    poorDecisions: string | null;
    repeatedMistakes: string | null;
    lessonsLearned: string | null;
    strategyObservations: string | null;
    improvementGoals: string | null;
  }[];
  accounts: { id: string; name: string }[];
  suggestedPeriodStart: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(saveReviewAction, idleFormState);

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Write a review</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            The period summary below the form pulls your ACTUAL journal data for the selected week or month — nothing is generated.
          </p>
          <form action={action} className="mt-3 space-y-4">
            {state.status === "error" ? (
              <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{state.message}</p>
            ) : null}
            {state.status === "success" ? (
              <p className="rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">{state.message}</p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-4">
              <Field>
                <FieldLabel htmlFor="r-type">Period type</FieldLabel>
                <select id="r-type" name="periodType" defaultValue="WEEKLY" className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="r-start">Period start (week or month)</FieldLabel>
                <Input id="r-start" name="periodStart" type="date" defaultValue={suggestedPeriodStart} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="r-account">Account (optional)</FieldLabel>
                <select id="r-account" name="accountId" defaultValue="" className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
                  <option value="">All accounts</option>
                  {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="r-count">Trades reviewed (optional)</FieldLabel>
                <Input id="r-count" name="tradesReviewed" inputMode="numeric" />
              </Field>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Field><FieldLabel htmlFor="r-best">Best decisions</FieldLabel><textarea id="r-best" name="bestDecisions" className={textareaClass} /></Field>
              <Field><FieldLabel htmlFor="r-poor">Poor decisions</FieldLabel><textarea id="r-poor" name="poorDecisions" className={textareaClass} /></Field>
              <Field><FieldLabel htmlFor="r-mistakes">Repeated mistakes</FieldLabel><textarea id="r-mistakes" name="repeatedMistakes" className={textareaClass} /></Field>
              <Field><FieldLabel htmlFor="r-lessons">Lessons learned</FieldLabel><textarea id="r-lessons" name="lessonsLearned" className={textareaClass} /></Field>
              <Field><FieldLabel htmlFor="r-strategy">Strategy observations</FieldLabel><textarea id="r-strategy" name="strategyObservations" className={textareaClass} /></Field>
              <Field><FieldLabel htmlFor="r-goals">Next period&apos;s improvement goals</FieldLabel><textarea id="r-goals" name="improvementGoals" className={textareaClass} /></Field>
            </div>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save review"}</Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {reviews.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No reviews written yet — weekly and monthly reviews work best with a few trades journaled first.</p>
        ) : (
          reviews.map((review) => (
            <Card key={review.id}>
              <CardContent className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">
                      {review.periodType === "WEEKLY" ? "Weekly" : "Monthly"} review · {review.periodStart} → {review.periodEnd}
                      {review.accountName ? ` · ${review.accountName}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{review.tradesReviewed} trade(s) reviewed</p>
                  </div>
                  <ConfirmDialog
                    trigger={<Button size="sm" variant="destructive">Delete</Button>}
                    title="Delete this review?"
                    description="The review text is permanently removed. This cannot be undone."
                    confirmLabel="Delete review"
                    destructive
                    onConfirm={async () => {
                      const result = await deleteReviewAction(review.id);
                      if (result.ok) {
                        toast.success("Review deleted.");
                        router.refresh();
                      } else {
                        toast.error(result.error.message);
                      }
                      return { ok: result.ok };
                    }}
                  />
                </div>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Best decisions</dt><dd className="mt-0.5 whitespace-pre-line">{review.bestDecisions ?? "—"}</dd></div>
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Poor decisions</dt><dd className="mt-0.5 whitespace-pre-line">{review.poorDecisions ?? "—"}</dd></div>
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Repeated mistakes</dt><dd className="mt-0.5 whitespace-pre-line">{review.repeatedMistakes ?? "—"}</dd></div>
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Lessons learned</dt><dd className="mt-0.5 whitespace-pre-line">{review.lessonsLearned ?? "—"}</dd></div>
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Strategy observations</dt><dd className="mt-0.5 whitespace-pre-line">{review.strategyObservations ?? "—"}</dd></div>
                  <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Improvement goals</dt><dd className="mt-0.5 whitespace-pre-line">{review.improvementGoals ?? "—"}</dd></div>
                </dl>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
