"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { deleteAIReviewAction, generateReviewAction } from "@/modules/ai-journal/actions";

/** Generate (weekly/monthly/custom) and delete AI reviews. */
export function ReviewActions({ providerConfigured, suggestedStart, suggestedToday }: { providerConfigured: boolean; suggestedStart: string; suggestedToday: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [periodType, setPeriodType] = useState<"WEEKLY" | "MONTHLY" | "CUSTOM">("WEEKLY");
  const [start, setStart] = useState<string>(suggestedStart);
  const [end, setEnd] = useState<string>(suggestedToday);
  const generate = () => {
    startTransition(async () => {
      const result = await generateReviewAction(periodType, start, periodType === "CUSTOM" ? end : undefined);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(result.data.aiError ? "Review saved with deterministic data (AI narrative unavailable)." : "Review generated and saved.");
      if (result.data.aiError) toast.info(result.data.aiError);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1 text-xs text-muted-foreground">
        Period type
        <select
          aria-label="Review period type"
          value={periodType}
          onChange={(event) => setPeriodType(event.target.value as "WEEKLY" | "MONTHLY" | "CUSTOM")}
          className="h-9 rounded-md border border-border bg-background px-2 text-sm"
        >
          <option value="WEEKLY">Weekly</option>
          <option value="MONTHLY">Monthly</option>
          <option value="CUSTOM">Custom</option>
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
        {periodType === "MONTHLY" ? "Month (any date in month)" : "Start"}
        <Input aria-label="Review period start" type="date" value={start} onChange={(event) => setStart(event.target.value)} />
      </label>
      {periodType === "CUSTOM" ? (
        <label className="space-y-1 text-xs text-muted-foreground">
          End
          <Input aria-label="Review period end" type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
        </label>
      ) : null}
      <Button size="sm" onClick={generate} disabled={pending}>
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <FileText className="size-3.5" aria-hidden="true" />}
        Generate review
      </Button>
      {!providerConfigured ? (
        <span className="text-xs text-warning">
          No provider configured — the deterministic journal facts (Section A) are still generated and saved; the AI interpretation (Section B) cannot be generated and nothing is simulated.
        </span>
      ) : null}
    </div>
  );
}

export function DeleteReviewButton({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={<Button size="sm" variant="destructive">Delete</Button>}
      title="Delete this AI review?"
      description="The saved review is permanently removed."
      confirmLabel="Delete review"
      destructive
      onConfirm={async () => {
        const result = await deleteAIReviewAction(reviewId);
        if (result.ok) {
          toast.success("Review deleted.");
          router.refresh();
        } else {
          toast.error(result.error.message);
        }
        return { ok: result.ok };
      }}
    />
  );
}
