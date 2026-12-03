"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dismissInsightAction, generateInsightsAction } from "@/modules/ai-journal/actions";

/** Generate/dismiss controls for the insights page. */
export function InsightActions({ disabledReason }: { disabledReason: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const generate = () => {
    startTransition(async () => {
      const result = await generateInsightsAction("ALL");
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(`${result.data.count} insight(s) generated from your journal records.`);
      if (result.data.narrativeError) toast.info(result.data.narrativeError);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" onClick={generate} disabled={pending || disabledReason !== null}>
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
        Generate insights
      </Button>
      {disabledReason ? <span className="text-xs text-muted-foreground">{disabledReason}</span> : null}
    </div>
  );
}

export function DismissInsightButton({ insightId }: { insightId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-label="Dismiss insight"
      className="text-muted-foreground hover:text-destructive"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await dismissInsightAction(insightId);
          if (result.ok) {
            toast.success("Insight dismissed.");
            router.refresh();
          } else {
            toast.error(result.error.message);
          }
        });
      }}
    >
      <X className="size-3.5" />
    </button>
  );
}
