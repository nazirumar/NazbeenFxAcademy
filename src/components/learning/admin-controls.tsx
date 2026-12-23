"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addItemAction, createStageAction, removeItemAction, reorderStagesAction,
  setItemRequiredAction, setPathStatusAction, upsertAchievementAction, upsertSkillAction, upsertXpRuleAction,
} from "@/modules/learning/admin-actions";

/** Publish / archive controls (admin, audited). */
export function PathStatusButtons({ pathId, published }: { pathId: string; published: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const run = (action: "publish" | "archive") => {
    startTransition(async () => {
      const result = await setPathStatusAction({ pathId, action });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(action === "publish" ? "Path published (revision bumped)." : "Path archived — enrollments and progress are kept.");
      router.refresh();
    });
  };
  return (
    <>
      <Button type="button" size="sm" disabled={pending} onClick={() => run("publish")}>{published ? "Re-publish" : "Publish"}</Button>
      {published ? <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run("archive")}>Archive</Button> : null}
    </>
  );
}

export interface AdminStage {
  id: string;
  title: string;
  order: number;
  items: { id: string; kind: string; title: string; isRequired: boolean; estimatedMinutes: number | null }[];
}

type CourseOption = { id: string; title: string; slug?: string; status?: string; category?: { name: string } | null };
type LessonOption = { id: string; title: string; course?: { title: string } | null };
type QuizOption = { id: string; title: string; published?: boolean };

/** Stage + item manager (client). Structural changes are validated server-side. */
export function StageManager({
  pathId,
  stages,
  courses,
  lessons,
  quizzes,
  usedCourseIds = [],
}: {
  pathId: string;
  stages: AdminStage[];
  courses: CourseOption[];
  lessons: LessonOption[];
  quizzes: QuizOption[];
  usedCourseIds?: string[];
}) {
  const [pending, startTransition] = useTransition();
  const [stageTitle, setStageTitle] = useState("");
  const [kind, setKind] = useState("COURSE");
  const [refId, setRefId] = useState("");
  const [activityTitle, setActivityTitle] = useState("");
  const [activityMinutes, setActivityMinutes] = useState("30");
  const [isRequired, setIsRequired] = useState(true);
  const router = useRouter();

  const refresh = () => router.refresh();

  const addStage = () => {
    startTransition(async () => {
      const result = await createStageAction({ pathId, title: stageTitle });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Stage added at the end — reorder below.");
      setStageTitle("");
      refresh();
    });
  };

  const addItem = (stageId: string) => {
    startTransition(async () => {
      const result = await addItemAction({
        stageId,
        kind: kind as "COURSE",
        courseId: kind === "COURSE" ? refId || null : null,
        lessonId: kind === "LESSON" ? refId || null : null,
        quizId: kind === "QUIZ" ? refId || null : null,
        title: kind === "ACTIVITY" ? activityTitle || null : null,
        minStudySeconds: kind === "ACTIVITY" ? Number(activityMinutes) * 60 || null : null,
        anchorCourseId: kind === "ACTIVITY" ? refId || null : null,
        isRequired,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Item added.");
      refresh();
    });
  };

  const removeItem = (itemId: string) => {
    startTransition(async () => {
      const result = await removeItemAction(itemId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Item removed.");
      refresh();
    });
  };

  const toggleRequired = (itemId: string, isRequired: boolean) => {
    startTransition(async () => {
      const result = await setItemRequiredAction({ itemId, isRequired: !isRequired });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      refresh();
    });
  };

  const moveStage = (stageId: string, direction: "up" | "down") => {
    const ids = stages.map((stage) => stage.id);
    const index = ids.indexOf(stageId);
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= ids.length) return;
    const reordered = [...ids];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved!);
    startTransition(async () => {
      const result = await reorderStagesAction({ pathId, stageIds: reordered });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      refresh();
    });
  };

  const refOptions = kind === "COURSE" ? courses : kind === "LESSON" ? lessons : kind === "QUIZ" ? quizzes : courses;
  const usedCourseSet = new Set(usedCourseIds);

  return (
    <div className="space-y-4">
      <section aria-label="Add stage" className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-4">
        <div className="space-y-1">
          <Label htmlFor="stage-title">New stage title</Label>
          <Input id="stage-title" value={stageTitle} onChange={(event) => setStageTitle(event.target.value)} placeholder="e.g. Market structure foundations" />
        </div>
        <Button type="button" size="sm" disabled={pending || stageTitle.trim().length < 3} onClick={addStage}>Add stage</Button>
      </section>

      {stages.map((stage, index) => (
        <section key={stage.id} aria-label={`Stage: ${stage.title}`} className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Stage {index + 1}: {stage.title}</h3>
            <div className="flex gap-1">
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending || index === 0} onClick={() => moveStage(stage.id, "up")}>↑</Button>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending || index === stages.length - 1} onClick={() => moveStage(stage.id, "down")}>↓</Button>
            </div>
          </div>

          <ul className="mt-3 space-y-1.5">
            {stage.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-secondary/40 px-3 py-2 text-sm">
                <span>
                  {item.title} <span className="ml-1 text-xs text-muted-foreground">{item.kind.toLowerCase()}{item.isRequired ? "" : " · optional"}</span>
                </span>
                <span className="flex gap-1">
                  <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={pending} onClick={() => toggleRequired(item.id, item.isRequired)}>
                    {item.isRequired ? "Make optional" : "Make required"}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs text-destructive" disabled={pending} onClick={() => removeItem(item.id)}>Remove</Button>
                </span>
              </li>
            ))}
            {stage.items.length === 0 ? <li className="text-xs text-muted-foreground">No items yet — add the first below.</li> : null}
          </ul>

          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
            <div className="space-y-1">
              <Label htmlFor={`kind-${stage.id}`} className="text-xs">Item kind</Label>
              <select id={`kind-${stage.id}`} value={kind} onChange={(event) => { setKind(event.target.value); setRefId(""); }} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                {["COURSE", "LESSON", "QUIZ", "ACTIVITY"].map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </div>
            {kind === "ACTIVITY" ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor={`activity-title-${stage.id}`} className="text-xs">Activity title</Label>
                  <Input id={`activity-title-${stage.id}`} value={activityTitle} onChange={(event) => setActivityTitle(event.target.value)} className="w-56" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`activity-min-${stage.id}`} className="text-xs">Min study minutes</Label>
                  <Input id={`activity-min-${stage.id}`} type="number" min={1} max={240} value={activityMinutes} onChange={(event) => setActivityMinutes(event.target.value)} className="w-20" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`anchor-${stage.id}`} className="text-xs">Anchor course (study sessions)</Label>
                  <select id={`anchor-${stage.id}`} value={refId} onChange={(event) => setRefId(event.target.value)} className="min-w-56 rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                    <option value="">Select…</option>
                    {courses.map((course) => <option key={course.id} value={course.id}>{course.title}{course.category?.name ? ` — ${course.category.name}` : ""}</option>)}
                  </select>
                </div>
              </>
            ) : (
              <div className="space-y-1">
                <Label htmlFor={`ref-${stage.id}`} className="text-xs">{kind === "COURSE" ? "Course" : kind === "LESSON" ? "Lesson" : "Quiz"}</Label>
                <select id={`ref-${stage.id}`} value={refId} onChange={(event) => setRefId(event.target.value)} className="min-w-56 rounded-md border border-border bg-background px-2 py-1.5 text-sm">
                  <option value="">Select…</option>
                  {refOptions.map((option) => {
                    const course = option as CourseOption;
                    const lesson = option as LessonOption;
                    const quiz = option as QuizOption;
                    const suffix =
                      kind === "COURSE"
                        ? [course.category?.name, course.status?.toLowerCase(), usedCourseSet.has(option.id) ? "already in path" : null].filter(Boolean).join(" · ")
                        : kind === "LESSON"
                          ? lesson.course?.title ?? ""
                          : quiz.published === false
                            ? "draft"
                            : "";
                    return (
                      <option key={option.id} value={option.id}>
                        {option.title}{suffix ? ` — ${suffix}` : ""}
                      </option>
                    );
                  })}
                </select>
                {kind === "COURSE" && refId && usedCourseSet.has(refId) ? (
                  <p className="max-w-xs text-[11px] text-muted-foreground">This course is already used in this path (adding it again is allowed, but usually not intended).</p>
                ) : null}
              </div>
            )}
            <label className="inline-flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={isRequired} onChange={(event) => setIsRequired(event.target.checked)} className="size-3.5" /> Required
            </label>
            <Button type="button" size="sm" variant="outline" disabled={pending || (kind !== "ACTIVITY" ? refId === "" : activityTitle.trim().length < 3 || refId === "")} onClick={() => addItem(stage.id)}>Add item</Button>
          </div>
        </section>
      ))}
    </div>
  );
}

/** Skill editor (admin, structured criteria only). */
export function SkillEditor({ skill }: { skill: { id?: string; slug: string; name: string; description: string; category: string; displayOrder: number; lessonsRequired: number; quizzesRequired: number; passThresholdPercent: number; repeatEvidenceRequired: boolean; instructorVerificationRequired: boolean; status: string } | null }) {
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    slug: skill?.slug ?? "",
    name: skill?.name ?? "",
    description: skill?.description ?? "",
    category: skill?.category ?? "",
    displayOrder: skill?.displayOrder ?? 100,
    lessonsRequired: skill?.lessonsRequired ?? 1,
    quizzesRequired: skill?.quizzesRequired ?? 1,
    passThresholdPercent: skill?.passThresholdPercent ?? 70,
    repeatEvidenceRequired: skill?.repeatEvidenceRequired ?? false,
    instructorVerificationRequired: skill?.instructorVerificationRequired ?? false,
    status: skill?.status ?? "ACTIVE",
  });
  const router = useRouter();

  const submit = () => {
    startTransition(async () => {
      const result = await upsertSkillAction({ ...form, id: skill?.id, status: form.status as "ACTIVE" | "RETIRED", displayOrder: Number(form.displayOrder), lessonsRequired: Number(form.lessonsRequired), quizzesRequired: Number(form.quizzesRequired), passThresholdPercent: Number(form.passThresholdPercent) });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(skill?.id ? "Skill updated." : "Skill created.");
      router.refresh();
    });
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="skill-slug">Slug</Label><Input id="skill-slug" value={form.slug} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} className="font-mono" /></div>
      <div className="space-y-1"><Label htmlFor="skill-name">Name</Label><Input id="skill-name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="skill-description">Description</Label><Input id="skill-description" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></div>
      <div className="space-y-1"><Label htmlFor="skill-category">Category</Label><Input id="skill-category" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} /></div>
      <div className="space-y-1"><Label htmlFor="skill-order">Display order</Label><Input id="skill-order" type="number" value={form.displayOrder} onChange={(event) => setForm((current) => ({ ...current, displayOrder: Number(event.target.value) }))} /></div>
      <div className="space-y-1"><Label htmlFor="skill-lessons">Lessons required for PRACTISING</Label><Input id="skill-lessons" type="number" min={0} max={50} value={form.lessonsRequired} onChange={(event) => setForm((current) => ({ ...current, lessonsRequired: Number(event.target.value) }))} /></div>
      <div className="space-y-1"><Label htmlFor="skill-quizzes">Quiz passes for DEMONSTRATED</Label><Input id="skill-quizzes" type="number" min={0} max={20} value={form.quizzesRequired} onChange={(event) => setForm((current) => ({ ...current, quizzesRequired: Number(event.target.value) }))} /></div>
      <div className="space-y-1"><Label htmlFor="skill-threshold">Pass threshold (%)</Label><Input id="skill-threshold" type="number" min={0} max={100} value={form.passThresholdPercent} onChange={(event) => setForm((current) => ({ ...current, passThresholdPercent: Number(event.target.value) }))} /></div>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={form.repeatEvidenceRequired} onChange={(event) => setForm((current) => ({ ...current, repeatEvidenceRequired: event.target.checked }))} className="size-4" /> Repeat evidence required</label>
        <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={form.instructorVerificationRequired} onChange={(event) => setForm((current) => ({ ...current, instructorVerificationRequired: event.target.checked }))} className="size-4" /> Instructor verification required</label>
        <Button type="button" size="sm" disabled={pending} onClick={submit}>{pending ? "Saving…" : skill?.id ? "Save skill" : "Create skill"}</Button>
      </div>
    </div>
  );
}

/** Achievement editor (admin, declarative criteria). */
export function AchievementEditor() {
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({ slug: "", name: "", description: "", icon: "Award", category: "Learning", rarityLabel: "", xpReward: 25, metric: "lessonsCompleted", threshold: 5 });
  const router = useRouter();

  const submit = () => {
    startTransition(async () => {
      const result = await upsertAchievementAction({ ...form, rarityLabel: form.rarityLabel || null, xpReward: Number(form.xpReward), threshold: Number(form.threshold), metric: form.metric as never });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Achievement created.");
      setForm((current) => ({ ...current, slug: "", name: "", description: "" }));
      router.refresh();
    });
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="ach-slug">Slug</Label><Input id="ach-slug" value={form.slug} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} className="font-mono" /></div>
      <div className="space-y-1"><Label htmlFor="ach-name">Name</Label><Input id="ach-name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="ach-description">Description</Label><Input id="ach-description" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></div>
      <div className="space-y-1"><Label htmlFor="ach-icon">Icon (lucide name)</Label><Input id="ach-icon" value={form.icon} onChange={(event) => setForm((current) => ({ ...current, icon: event.target.value }))} /></div>
      <div className="space-y-1"><Label htmlFor="ach-category">Category</Label><Input id="ach-category" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} /></div>
      <div className="space-y-1"><Label htmlFor="ach-rarity">Rarity label (optional)</Label><Input id="ach-rarity" value={form.rarityLabel} onChange={(event) => setForm((current) => ({ ...current, rarityLabel: event.target.value }))} /></div>
      <div className="space-y-1"><Label htmlFor="ach-xp">XP reward</Label><Input id="ach-xp" type="number" min={0} value={form.xpReward} onChange={(event) => setForm((current) => ({ ...current, xpReward: Number(event.target.value) }))} /></div>
      <div className="space-y-1">
        <Label htmlFor="ach-metric">Metric</Label>
        <select id="ach-metric" value={form.metric} onChange={(event) => setForm((current) => ({ ...current, metric: event.target.value }))} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
          {["lessonsCompleted", "quizzesPassed", "coursesCompleted", "streakDays", "goalsCompleted", "pathsEnrolled", "riskLessonsCompleted"].map((metric) => <option key={metric} value={metric}>{metric}</option>)}
        </select>
      </div>
      <div className="space-y-1"><Label htmlFor="ach-threshold">Threshold</Label><Input id="ach-threshold" type="number" min={1} value={form.threshold} onChange={(event) => setForm((current) => ({ ...current, threshold: Number(event.target.value) }))} /></div>
      <div className="sm:col-span-2"><Button type="button" size="sm" disabled={pending} onClick={submit}>{pending ? "Creating…" : "Create achievement"}</Button></div>
    </div>
  );
}

/** XP rule editor + admin adjustment (audited). */
export function XpRuleEditor({ rules }: { rules: { eventType: string; points: number; description: string; enabled: boolean }[] }) {
  const [pending, startTransition] = useTransition();
  const [points, setPoints] = useState<Record<string, number>>(Object.fromEntries(rules.map((rule) => [rule.eventType, rule.points])));
  const [adjustEmail, setAdjustEmail] = useState("");
  const [adjustPoints, setAdjustPoints] = useState("0");
  const [adjustReason, setAdjustReason] = useState("");
  const router = useRouter();

  const save = (eventType: string) => {
    startTransition(async () => {
      const result = await upsertXpRuleAction({ eventType: eventType as never, points: points[eventType] ?? 0, description: rules.find((rule) => rule.eventType === eventType)?.description });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(`${eventType} rule updated (audited).`);
      router.refresh();
    });
  };

  const adjust = () => {
    startTransition(async () => {
      const user = await fetch("/api/admin/learning/adjust-xp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: adjustEmail, points: Number(adjustPoints), reason: adjustReason }),
      }).then((response) => response.json()).catch(() => null);
      if (!user?.ok) {
        toast.error(user?.error?.message ?? "Adjustment failed.");
        return;
      }
      toast.success("Adjustment recorded with an audit entry.");
      setAdjustEmail("");
      setAdjustPoints("0");
      setAdjustReason("");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <ul className="space-y-2">
        {rules.map((rule) => (
          <li key={rule.eventType} className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-3">
            <div className="min-w-48">
              <p className="text-sm font-medium">{rule.eventType.replaceAll("_", " ").toLowerCase()}</p>
              <p className="text-xs text-muted-foreground">{rule.description}</p>
            </div>
            <Input type="number" min={0} value={points[rule.eventType] ?? rule.points} onChange={(event) => setPoints((current) => ({ ...current, [rule.eventType]: Number(event.target.value) }))} className="w-24" aria-label={`Points for ${rule.eventType}`} />
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => save(rule.eventType)}>Save</Button>
          </li>
        ))}
      </ul>

      <section aria-label="Manual XP adjustment" className="rounded-xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold">Manual adjustment (audited, immutable ledger)</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <Input placeholder="student@email" value={adjustEmail} onChange={(event) => setAdjustEmail(event.target.value)} aria-label="Student email" />
          <Input type="number" placeholder="Points (+/-)" value={adjustPoints} onChange={(event) => setAdjustPoints(event.target.value)} aria-label="Points" />
          <Input placeholder="Reason (required)" value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} aria-label="Reason" />
          <Button type="button" size="sm" variant="outline" disabled={pending || adjustEmail.length < 5 || adjustReason.trim().length < 3 || Number(adjustPoints) === 0} onClick={adjust}>Apply</Button>
        </div>
      </section>
    </div>
  );
}
