"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createSessionAction, deleteSessionDraftAction, duplicateSessionAction, issueCheckinCodeAction,
  transitionSessionAction, updateSessionAction,
} from "@/modules/live/actions";
import type { LiveSessionStatus, LiveSessionType, LiveSessionVisibility } from "@prisma/client";

const TYPES: LiveSessionType[] = ["LIVE_CLASS", "WEBINAR", "WORKSHOP", "QA_SESSION", "MENTORSHIP", "STRATEGY_REVIEW", "COURSE_LIVE", "COMMUNITY_SESSION"];
const VISIBILITIES: { value: LiveSessionVisibility; label: string }[] = [
  { value: "PUBLIC", label: "Public (all members)" },
  { value: "MEMBERS", label: "Registered users" },
  { value: "PAID_MEMBERS", label: "Paid membership required" },
  { value: "COURSE_ENROLLED", label: "Course enrolled students" },
  { value: "PRIVATE", label: "Private (staff only)" },
];

export interface SessionEditorValues {
  id?: string;
  title: string;
  summary: string;
  description: string;
  type: LiveSessionType;
  categoryId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  capacity: string;
  waitlistEnabled: boolean;
  registrationDeadline: string;
  visibility: LiveSessionVisibility;
  joinWindowMinutes: string;
  featured: boolean;
  providerId: string;
  meetingUrl: string;
  meetingInstructions: string;
  courseId: string;
  instructorIds: string[];
}

const TIMEZONES = ["UTC", "Europe/London", "Europe/Berlin", "Europe/Istanbul", "Africa/Lagos", "Asia/Dubai", "Asia/Karachi", "Asia/Kolkata", "Asia/Shanghai", "Asia/Tokyo", "America/New_York", "America/Chicago", "America/Los_Angeles"];

/** Create/edit session form (client). All validation re-runs server-side. */
export function SessionEditor({
  values,
  categories,
  providers,
  instructors,
  courses,
}: {
  values: SessionEditorValues;
  categories: { id: string; name: string }[];
  providers: { id: string; name: string; kind: string }[];
  instructors: { id: string; label: string }[];
  courses: { id: string; title: string }[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [values_, setValues] = useState<SessionEditorValues>(values);
  const router = useRouter();

  const set = (patch: Partial<SessionEditorValues>) => setValues((current) => ({ ...current, ...patch }));

  const submit = () => {
    setError(null);
    const payload = {
      title: values_.title,
      summary: values_.summary,
      description: values_.description,
      type: values_.type,
      categoryId: values_.categoryId || null,
      startsAt: new Date(values_.startsAt).toISOString(),
      endsAt: new Date(values_.endsAt).toISOString(),
      timezone: values_.timezone,
      capacity: values_.capacity ? Number(values_.capacity) : null,
      waitlistEnabled: values_.waitlistEnabled,
      registrationDeadline: values_.registrationDeadline ? new Date(values_.registrationDeadline).toISOString() : null,
      visibility: values_.visibility,
      joinWindowMinutes: values_.joinWindowMinutes ? Number(values_.joinWindowMinutes) : 15,
      featured: values_.featured,
      providerId: values_.providerId || null,
      meetingUrl: values_.meetingUrl || null,
      meetingInstructions: values_.meetingInstructions || null,
      courseId: values_.courseId || null,
      instructorIds: values_.instructorIds,
    };
    startTransition(async () => {
      const result = values_.id
        ? await updateSessionAction({ id: values_.id, ...payload })
        : await createSessionAction(payload);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      toast.success(values_.id ? "Session updated." : "Session created as a draft — publish it when ready.");
      router.push(`/instructor/live/${result.data.id}`);
    });
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="session-title">Title</Label>
          <Input id="session-title" value={values_.title} onChange={(event) => set({ title: event.target.value })} maxLength={140} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="session-summary">Summary (shown on cards)</Label>
          <Textarea id="session-summary" value={values_.summary} onChange={(event) => set({ summary: event.target.value })} rows={2} maxLength={280} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="session-description">Description (Markdown)</Label>
          <Textarea id="session-description" value={values_.description} onChange={(event) => set({ description: event.target.value })} rows={8} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-type">Session type</Label>
          <select id="session-type" value={values_.type} onChange={(event) => set({ type: event.target.value as LiveSessionType })} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            {TYPES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ").toLowerCase()}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-category">Category</Label>
          <select id="session-category" value={values_.categoryId} onChange={(event) => set({ categoryId: event.target.value })} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">No category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-start">Start (enter the time in UTC)</Label>
          <Input id="session-start" type="datetime-local" value={values_.startsAt.slice(0, 16)} onChange={(event) => set({ startsAt: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-end">End (after start)</Label>
          <Input id="session-end" type="datetime-local" value={values_.endsAt.slice(0, 16)} onChange={(event) => set({ endsAt: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-timezone">Displayed timezone (IANA)</Label>
          <select id="session-timezone" value={values_.timezone} onChange={(event) => set({ timezone: event.target.value })} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            {TIMEZONES.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-deadline">Registration deadline (optional)</Label>
          <Input id="session-deadline" type="datetime-local" value={values_.registrationDeadline?.slice(0, 16) ?? ""} onChange={(event) => set({ registrationDeadline: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-capacity">Capacity (empty = unlimited)</Label>
          <Input id="session-capacity" type="number" min={1} value={values_.capacity} onChange={(event) => set({ capacity: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-join">Join window (minutes before start)</Label>
          <Input id="session-join" type="number" min={0} max={120} value={values_.joinWindowMinutes} onChange={(event) => set({ joinWindowMinutes: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-visibility">Visibility</Label>
          <select id="session-visibility" value={values_.visibility} onChange={(event) => set({ visibility: event.target.value as LiveSessionVisibility })} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            {VISIBILITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-course">Linked course (optional)</Label>
          <select id="session-course" value={values_.courseId} onChange={(event) => set({ courseId: event.target.value })} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">No course</option>
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-provider">Meeting provider</Label>
          <select id="session-provider" value={values_.providerId} onChange={(event) => set({ providerId: event.target.value })} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="">No meeting yet</option>
            {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name} ({provider.kind.toLowerCase()})</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="session-meeting-url">Meeting URL (https, provider-approved domain)</Label>
          <Input id="session-meeting-url" type="url" value={values_.meetingUrl} onChange={(event) => set({ meetingUrl: event.target.value })} placeholder="https://meet.google.com/…" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="session-instructions">Meeting access instructions (shown to registered students)</Label>
          <Textarea id="session-instructions" value={values_.meetingInstructions} onChange={(event) => set({ meetingInstructions: event.target.value })} rows={2} maxLength={500} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="session-instructors">Assigned instructors (you are included automatically when you create)</Label>
          <select
            id="session-instructors"
            multiple
            value={values_.instructorIds}
            onChange={(event) => set({ instructorIds: [...event.target.selectedOptions].map((option) => option.value) })}
            className="h-28 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.label}</option>)}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={values_.waitlistEnabled} onChange={(event) => set({ waitlistEnabled: event.target.checked })} className="size-4" />
          Waitlist when full
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={values_.featured} onChange={(event) => set({ featured: event.target.checked })} className="size-4" />
          Featured on the overview (admin curation)
        </label>
      </div>

      {error ? <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : values_.id ? "Save changes" : "Create session (draft)"}</Button>
        <Button type="button" variant="ghost" onClick={() => router.back()}>Cancel</Button>
      </div>
    </form>
  );
}

/** Lifecycle controls (client): publish/schedule/cancel/postpone/complete/duplicate. */
export function SessionLifecycleControls({
  sessionId,
  status,
  startsAt,
  endsAt,
}: {
  sessionId: string;
  status: LiveSessionStatus;
  startsAt: Date;
  endsAt: Date;
}) {
  const [pending, startTransition] = useTransition();
  const [postponeReason, setPostponeReason] = useState("");
  const [showPostpone, setShowPostpone] = useState(false);
  const [newStart, setNewStart] = useState("");
  const router = useRouter();

  const run = (to: LiveSessionStatus, extra: { reason?: string; newStartsAt?: string; newEndsAt?: string } = {}) => {
    // Destructive transitions require explicit confirmation.
    const needsConfirm = to === "CANCELLED" || to === "COMPLETED" || to === "POSTPONED";
    if (needsConfirm && !window.confirm(`Move this session to ${to.toLowerCase()}? Registrants will be notified where applicable.`)) {
      return;
    }
    startTransition(async () => {
      const result = await transitionSessionAction({ sessionId, to, ...extra });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(`Session is now ${result.data.status.toLowerCase()}. Registrants are notified where applicable.`);
      setShowPostpone(false);
      router.refresh();
    });
  };

  const duplicate = () => {
    startTransition(async () => {
      const result = await duplicateSessionAction(sessionId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Draft copy created (one week later).");
      router.push(`/instructor/live/${result.data.id}`);
    });
  };

  const removeDraft = () => {
    if (!window.confirm("Delete this draft permanently?")) return;
    startTransition(async () => {
      const result = await deleteSessionDraftAction(sessionId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Draft deleted.");
      router.push("/instructor/live");
    });
  };

  const issueCode = () => {
    startTransition(async () => {
      const result = await issueCheckinCodeAction(sessionId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(`Check-in code: ${result.data.code} — share it only with participants in the room.`);
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <p className="text-sm">
        Current status: <span className="font-semibold">{status}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {status === "DRAFT" ? (
          <>
            <Button type="button" size="sm" disabled={pending} onClick={() => run("PUBLISHED")}>Publish (open registration)</Button>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run("SCHEDULED")}>Schedule (registration closed)</Button>
            <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={removeDraft}>Delete draft</Button>
          </>
        ) : null}
        {status === "PUBLISHED" ? (
          <>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run("SCHEDULED")}>Close registration</Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setShowPostpone((current) => !current)}>Postpone</Button>
            <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => run("CANCELLED", { reason: postponeReason || undefined })}>Cancel session</Button>
          </>
        ) : null}
        {status === "SCHEDULED" ? (
          <>
            <Button type="button" size="sm" disabled={pending} onClick={() => run("PUBLISHED")}>Open registration</Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setShowPostpone((current) => !current)}>Postpone</Button>
            <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => run("CANCELLED", { reason: postponeReason || undefined })}>Cancel session</Button>
          </>
        ) : null}
        {status === "LIVE" || (status === "PUBLISHED" && startsAt.getTime() <= Number(new Date())) ? (
          <Button type="button" size="sm" disabled={pending} onClick={() => run("COMPLETED")}>Complete session</Button>
        ) : null}
        {status === "POSTPONED" || status === "CANCELLED" ? (
          <Button type="button" size="sm" disabled={pending || newStart.length === 0} onClick={() => run("PUBLISHED", { newStartsAt: new Date(newStart).toISOString(), newEndsAt: new Date(new Date(newStart).getTime() + (endsAt.getTime() - startsAt.getTime())).toISOString(), reason: postponeReason || undefined })}>
            Reinstate with new date
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={duplicate}>Duplicate</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={issueCode}>Issue check-in code</Button>
      </div>
      {showPostpone || status === "POSTPONED" || status === "CANCELLED" ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <Input type="datetime-local" aria-label="New start time" value={newStart} onChange={(event) => setNewStart(event.target.value)} />
          <Input placeholder="Reason (recorded + notified)" aria-label="Reason" value={postponeReason} onChange={(event) => setPostponeReason(event.target.value)} />
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(status === "CANCELLED" ? "PUBLISHED" : "POSTPONED", { reason: postponeReason || undefined, ...(newStart ? { newStartsAt: new Date(newStart).toISOString(), newEndsAt: new Date(new Date(newStart).getTime() + (endsAt.getTime() - startsAt.getTime())).toISOString() } : {}) })}>
            Apply
          </Button>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">Cancelled and completed sessions are terminal for registration; reinstatement requires a new date and notifies all registrants.</p>
    </div>
  );
}
