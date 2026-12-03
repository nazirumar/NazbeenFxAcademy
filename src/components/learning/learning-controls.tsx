"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  completeRecommendationAction, dismissRecommendationAction, explainRecommendationAction,
} from "@/modules/learning/actions";
import { enrollInPathAction, withdrawFromPathAction } from "@/modules/learning/actions";
import { refreshGoalAction, setGoalStatusAction, deleteGoalAction } from "@/modules/learning/actions";
import { createGoalAction } from "@/modules/learning/actions";

/** Recommendation card actions: explain (optional AI), dismiss, mark done. */
export function RecommendationActions({ recommendationId }: { recommendationId: string }) {
  const [pending, startTransition] = useTransition();
  const [explanation, setExplanation] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const router = useRouter();

  const explain = () => {
    startTransition(async () => {
      const result = await explainRecommendationAction(recommendationId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setExplanation(result.data.explanation);
      setAiNotice(result.data.generated ? null : (result.data.reason ?? null));
    });
  };

  const act = (kind: "dismiss" | "complete") => {
    startTransition(async () => {
      const result = kind === "dismiss" ? await dismissRecommendationAction(recommendationId) : await completeRecommendationAction(recommendationId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(kind === "dismiss" ? "Recommendation dismissed." : "Marked as completed.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={pending} onClick={explain}>
          Explain
        </Button>
        <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending} onClick={() => act("complete")}>
          Mark done
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" disabled={pending} onClick={() => act("dismiss")}>
          Dismiss
        </Button>
      </div>
      {explanation ? (
        <p className="rounded-lg border border-border bg-secondary/40 p-2 text-xs leading-relaxed text-muted-foreground">
          {explanation}
          {aiNotice ? <span className="mt-1 block italic">{aiNotice}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

/** Path enrollment / withdrawal. */
export function PathEnrollButton({ pathId, enrolled }: { pathId: string; enrolled: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = () => {
    startTransition(async () => {
      const result = enrolled ? await withdrawFromPathAction(pathId) : await enrollInPathAction(pathId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(enrolled ? "You left the learning path (progress kept)." : "Enrolled — your roadmap is ready.");
      router.refresh();
    });
  };

  return (
    <Button type="button" size="sm" variant={enrolled ? "outline" : "default"} disabled={pending} onClick={run}>
      {pending ? "Working…" : enrolled ? "Leave path" : "Start this path"}
    </Button>
  );
}

/** Goal lifecycle controls. */
export function GoalControls({ goalId, status }: { goalId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (kind: "refresh" | "pause" | "resume" | "complete" | "cancel" | "delete") => {
    startTransition(async () => {
      if (kind === "delete" && !window.confirm("Delete this goal?")) return;
      if (kind === "cancel" && !window.confirm("Cancel this goal?")) return;
      let result;
      if (kind === "refresh") result = await refreshGoalAction(goalId);
      else if (kind === "delete") result = await deleteGoalAction(goalId);
      else if (kind === "pause") result = await setGoalStatusAction({ goalId, status: "PAUSED" });
      else if (kind === "resume") result = await setGoalStatusAction({ goalId, status: "ACTIVE" });
      else if (kind === "cancel") result = await setGoalStatusAction({ goalId, status: "CANCELLED" });
      else result = await setGoalStatusAction({ goalId, status: "COMPLETED" });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(
        kind === "refresh" ? "Progress updated from your learning records."
          : kind === "delete" ? "Goal deleted."
          : `Goal ${kind === "pause" ? "paused" : kind === "resume" ? "resumed" : kind}.`,
      );
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap gap-1.5">
      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("refresh")}>
        Refresh progress
      </Button>
      {status === "ACTIVE" ? (
        <>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("pause")}>Pause</Button>
          <Button type="button" size="sm" variant="secondary" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("complete")}>Mark complete</Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" disabled={pending} onClick={() => run("cancel")}>Cancel</Button>
        </>
      ) : status === "PAUSED" ? (
        <Button type="button" size="sm" variant="secondary" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("resume")}>Resume</Button>
      ) : null}
      <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" disabled={pending} onClick={() => run("delete")}>Delete</Button>
    </div>
  );
}

export interface GoalTypeOption {
  value: string;
  label: string;
  needsRef: boolean;
  defaultTarget: number;
}

/** Create-goal form (client). */
export function CreateGoalForm({ types, courses, paths, skills }: {
  types: GoalTypeOption[];
  courses: { id: string; title: string }[];
  paths: { id: string; title: string }[];
  skills: { id: string; name: string }[];
}) {
  // refOptions unify to { id, label } below.
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [goalType, setGoalType] = useState(types[0]?.value ?? "");
  const [targetValue, setTargetValue] = useState(types[0]?.defaultTarget ?? 1);
  const [refId, setRefId] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const router = useRouter();

  const selectedType = types.find((type) => type.value === goalType);
  const refOptions: { id: string; label: string }[] = selectedType?.value === "COMPLETE_COURSE_BY_DATE" ? courses.map((course) => ({ id: course.id, label: course.title })) : selectedType?.value === "COMPLETE_PATH" ? paths.map((path) => ({ id: path.id, label: path.title })) : selectedType?.value === "PRACTISE_SKILL" ? skills.map((skill) => ({ id: skill.id, label: skill.name })) : [];

  const submit = () => {
    startTransition(async () => {
      const result = await createGoalAction({
        title,
        description: description || null,
        goalType: goalType as never,
        targetValue: targetValue,
        refType: refOptions.length > 0 ? (selectedType?.value === "COMPLETE_PATH" ? "path" : selectedType?.value === "PRACTISE_SKILL" ? "skill" : "course") : null,
        refId: refOptions.length > 0 ? refId || null : null,
        targetDate: targetDate || null,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Goal created — progress updates from your real learning records.");
      setTitle("");
      setDescription("");
      router.refresh();
    });
  };

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="goal-title">Goal title</Label>
        <Input id="goal-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Complete two lessons weekly" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="goal-type">Goal type</Label>
        <select
          id="goal-type"
          value={goalType}
          onChange={(event) => {
            setGoalType(event.target.value);
            const next = types.find((type) => type.value === event.target.value);
            setTargetValue(next?.defaultTarget ?? 1);
            setRefId("");
          }}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          {types.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="goal-target">Target</Label>
        <Input id="goal-target" type="number" min={1} value={targetValue} onChange={(event) => setTargetValue(Number(event.target.value))} />
      </div>
      {refOptions.length > 0 ? (
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="goal-ref">Related {selectedType?.value === "PRACTISE_SKILL" ? "skill" : selectedType?.value === "COMPLETE_PATH" ? "path" : "course"}</Label>
          <select id="goal-ref" value={refId} onChange={(event) => setRefId(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">Select…</option>
            {refOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </div>
      ) : null}
      {selectedType?.value === "COMPLETE_COURSE_BY_DATE" ? (
        <div className="space-y-1.5">
          <Label htmlFor="goal-date">Target date</Label>
          <Input id="goal-date" type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
        </div>
      ) : null}
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="goal-description">Description (optional)</Label>
        <Input id="goal-description" value={description} onChange={(event) => setDescription(event.target.value)} />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" size="sm" disabled={pending || title.trim().length < 4}>{pending ? "Creating…" : "Create goal"}</Button>
      </div>
    </form>
  );
}

import { refreshAchievementsAction } from "@/modules/learning/actions";

/** Re-evaluates achievements against real records (server-side criteria). */
export function AchievementRefresh() {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await refreshAchievementsAction();
          if (!result.ok) {
            toast.error(result.error.message);
            return;
          }
          if (result.data.earned.length > 0) toast.success(`New achievement(s): ${result.data.earned.map((item) => item.name).join(", ")}`);
          else toast.info("No new achievements yet — keep learning.");
          router.refresh();
        });
      }}
    >
      {pending ? "Checking…" : "Check for new achievements"}
    </Button>
  );
}
