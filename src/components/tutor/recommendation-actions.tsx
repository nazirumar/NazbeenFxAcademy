"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { generateRoadmapAction, setRecommendationStatusAction } from "@/modules/tutor/actions";

/** Generate + accept/dismiss/complete controls for the roadmap. */
export function RecommendationActions({ recommendationId }: { recommendationId?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const generate = () => {
    startTransition(async () => {
      const result = await generateRoadmapAction();
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(result.data.count > 0 ? `${result.data.count} recommendation(s) generated.` : "No new recommendations — your progress records are already covered.");
      router.refresh();
    });
  };

  const setStatus = (status: "ACCEPTED" | "DISMISSED" | "DONE", label: string) => {
    if (!recommendationId) return;
    startTransition(async () => {
      const result = await setRecommendationStatusAction(recommendationId, status);
      if (result.ok) {
        toast.success(label);
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  if (!recommendationId) {
    return (
      <Button size="sm" onClick={generate} disabled={pending}>
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-3.5" aria-hidden="true" />} Generate recommendations
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button size="sm" onClick={() => setStatus("ACCEPTED", "Recommendation accepted.")} disabled={pending}>
        <Check className="size-3.5" aria-hidden="true" /> Accept
      </Button>
      <Button size="sm" variant="outline" onClick={() => setStatus("DONE", "Marked as completed.")} disabled={pending}>Done</Button>
      <Button size="sm" variant="outline" onClick={() => setStatus("DISMISSED", "Dismissed — it will not be re-proposed for 14 days.")} disabled={pending}>
        <X className="size-3.5" aria-hidden="true" /> Dismiss
      </Button>
    </div>
  );
}
