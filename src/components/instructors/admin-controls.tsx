"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  reviewApplicationAction, setVerificationAction, assignInstructorAction, setAssignmentStatusAction, removeAssignmentAction,
} from "@/modules/instructors/actions";
import { saveProgramAction, setProgramStatusAction, assignProgramMentorAction, decideProgramApplicationAction, saveAgreementAction, setAgreementStatusAction, recomputeCompensationAction } from "@/modules/mentorship/admin-actions";
import { createNoteAction, createMentorAssignmentAction, updateMentorAssignmentAction, moderateFeedbackAction } from "@/modules/mentorship/admin-actions";
import { bookAppointmentAction, studentAppointmentActionAction, mentorAppointmentActionAction, saveAvailabilityAction, addExceptionAction, withdrawApplicationAction } from "@/modules/instructors/actions";
import { applyToProgramAction } from "@/modules/mentorship/actions";

/** Phase 13 client controls — thin wrappers; services own authorization. */

function err(result: { ok: boolean; error?: { message?: string } }): string | null {
  return result.ok ? null : (result.error?.message ?? "Something went wrong.");
}

// --- Instructor applications ---------------------------------------------------

export function ApplicationReviewControls({ applicationId, status }: { applicationId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  const router = useRouter();
  const act = (action: "start_review" | "request_info" | "approve" | "reject") => {
    startTransition(async () => {
      const result = await reviewApplicationAction({ applicationId, action, note: note || undefined });
      const error = err(result);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(`Application ${action.replace("_", " ")}.`);
      router.refresh();
    });
  };
  const editable = !["APPROVED", "REJECTED", "WITHDRAWN"].includes(status);
  return (
    <div className="space-y-2">
      {editable ? (
        <>
          <Label htmlFor={`note-${applicationId}`} className="text-xs">Review note (required for reject / request-info)</Label>
          <Input id={`note-${applicationId}`} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Reason or requested information" />
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={pending || !editable} onClick={() => act("start_review")}>Start review</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || !editable} onClick={() => act("request_info")}>Request info</Button>
        <Button type="button" size="sm" disabled={pending || !editable} onClick={() => act("approve")}>Approve</Button>
        <Button type="button" size="sm" variant="destructive" disabled={pending || !editable} onClick={() => act("reject")}>Reject</Button>
      </div>
      {!editable ? <p className="text-xs text-muted-foreground">Final decision recorded — the application is read-only.</p> : null}
    </div>
  );
}

export function WithdrawApplicationButton({ applicationId }: { applicationId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" disabled={pending}
      onClick={() => startTransition(async () => {
        if (!window.confirm("Withdraw this application?")) return;
        const result = await withdrawApplicationAction(applicationId);
        const error = err(result);
        if (error) toast.error(error);
        else { toast.success("Application withdrawn."); router.refresh(); }
      })}>
      Withdraw
    </Button>
  );
}

export function VerificationControls({ profileId, verified }: { profileId: string; verified: boolean }) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  const router = useRouter();
  const act = (value: boolean) => {
    startTransition(async () => {
      const result = await setVerificationAction({ profileId, verified: value, note });
      const error = err(result);
      if (error) toast.error(error);
      else { toast.success(value ? "Verification granted." : "Verification revoked."); router.refresh(); }
    });
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <Label htmlFor={`verify-${profileId}`} className="text-xs">Verification note</Label>
        <Input id={`verify-${profileId}`} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What was checked" className="w-64" />
      </div>
      <Button type="button" size="sm" disabled={pending || verified} onClick={() => act(true)}>Grant badge</Button>
      <Button type="button" size="sm" variant="outline" disabled={pending || !verified} onClick={() => act(false)}>Revoke</Button>
    </div>
  );
}

// --- Assignments ---------------------------------------------------------------

export function AssignInstructorForm({ courses, instructors }: { courses: { id: string; title: string }[]; instructors: { id: string; label: string }[] }) {
  const [pending, startTransition] = useTransition();
  const [permissions, setPermissions] = useState<string[]>([]);
  const router = useRouter();
  const ALL = ["VIEW_COURSE", "EDIT_COURSE", "MANAGE_CURRICULUM", "MANAGE_LESSONS", "PUBLISH_CONTENT", "VIEW_ENROLLED_STUDENTS", "REVIEW_ASSESSMENTS", "ANSWER_COURSE_QUESTIONS", "MODERATE_COURSE_DISCUSSIONS", "MANAGE_COURSE_LIVE_SESSIONS"];
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        formData.append("permissions", "");
        permissions.forEach((permission) => formData.append("permissions", permission));
        startTransition(async () => {
          const result = await assignInstructorAction(formData);
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Assignment saved."); setPermissions([]); router.refresh(); }
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="assign-course">Course</Label>
        <select id="assign-course" name="courseId" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
          {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="assign-instructor">Instructor</Label>
        <select id="assign-instructor" name="instructorId" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
          {instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.label}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="assign-role">Role</Label>
        <select id="assign-role" name="role" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
          <option value="LEAD">Lead</option>
          <option value="SUPPORTING">Supporting</option>
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="assign-responsibilities">Responsibilities</Label>
        <Input id="assign-responsibilities" name="responsibilities" placeholder="e.g. Live Q&A + assessments" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="assign-start">Starts (optional)</Label>
        <Input id="assign-start" name="startsAt" type="date" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="assign-end">Ends (optional)</Label>
        <Input id="assign-end" name="endsAt" type="date" />
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-xs font-medium text-muted-foreground">Permissions (blank = role default)</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {ALL.map((permission) => (
            <label key={permission} className="inline-flex items-center gap-2 text-xs">
              <input type="checkbox" checked={permissions.includes(permission)} onChange={(event) => setPermissions((current) => event.target.checked ? [...current, permission] : current.filter((row) => row !== permission))} className="size-3.5" />
              {permission.replaceAll("_", " ").toLowerCase()}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Assign"}</Button>
      </div>
    </form>
  );
}

export function AssignmentRowControls({ assignmentId, status }: { assignmentId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const run = (kind: "suspend" | "reactivate" | "end" | "remove") => {
    startTransition(async () => {
      if (kind === "remove" && !window.confirm("Remove this assignment? History is kept in the audit log.")) return;
      const result = kind === "remove" ? await removeAssignmentAction(assignmentId) : await setAssignmentStatusAction({ assignmentId, status: kind === "suspend" ? "SUSPENDED" : kind === "reactivate" ? "ACTIVE" : "ENDED" });
      const error = err(result);
      if (error) toast.error(error);
      else { toast.success(kind === "remove" ? "Assignment removed." : `Assignment ${kind}.`); router.refresh(); }
    });
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {status === "ACTIVE" ? <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("suspend")}>Suspend</Button> : null}
      {status === "SUSPENDED" ? <Button type="button" size="sm" variant="secondary" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("reactivate")}>Reactivate</Button> : null}
      {status !== "ENDED" ? <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("end")}>End</Button> : null}
      <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" disabled={pending} onClick={() => run("remove")}>Remove</Button>
    </div>
  );
}

// --- Mentorship programs ----------------------------------------------------------

export function ProgramStatusControls({ programId, status }: { programId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const NEXT: Record<string, { value: string; label: string }[]> = {
    DRAFT: [{ value: "PUBLISHED", label: "Publish" }, { value: "APPLICATION_OPEN", label: "Open applications" }],
    PUBLISHED: [{ value: "APPLICATION_OPEN", label: "Open applications" }, { value: "CANCELLED", label: "Cancel" }],
    APPLICATION_OPEN: [{ value: "APPLICATION_CLOSED", label: "Close applications" }, { value: "ACTIVE", label: "Activate" }],
    APPLICATION_CLOSED: [{ value: "ACTIVE", label: "Activate" }],
    ACTIVE: [{ value: "COMPLETED", label: "Complete" }, { value: "CANCELLED", label: "Cancel" }],
    COMPLETED: [{ value: "ARCHIVED", label: "Archive" }],
    CANCELLED: [{ value: "ARCHIVED", label: "Archive" }],
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {(NEXT[status] ?? []).map((option) => (
        <Button key={option.value} type="button" size="sm" variant={option.value === "CANCELLED" ? "outline" : "default"} className="h-7 px-2 text-xs" disabled={pending}
          onClick={() => startTransition(async () => {
            const result = await setProgramStatusAction({ programId, status: option.value as "ACTIVE" });
            const error = err(result);
            if (error) toast.error(error);
            else { toast.success(`Program ${option.label.toLowerCase()}.`); router.refresh(); }
          })}>
          {option.label}
        </Button>
      ))}
    </div>
  );
}

export function ProgramMentorControls({ programId, mentors }: { programId: string; mentors: { id: string; label: string }[] }) {
  const [pending, startTransition] = useTransition();
  const [mentorId, setMentorId] = useState("");
  const [isLead, setIsLead] = useState(false);
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <Label htmlFor={`mentor-${programId}`} className="text-xs">Add mentor</Label>
        <select id={`mentor-${programId}`} value={mentorId} onChange={(event) => setMentorId(event.target.value)} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm">
          <option value="">Select…</option>
          {mentors.map((mentor) => <option key={mentor.id} value={mentor.id}>{mentor.label}</option>)}
        </select>
      </div>
      <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={isLead} onChange={(event) => setIsLead(event.target.checked)} className="size-3.5" /> Lead</label>
      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending || mentorId === ""}
        onClick={() => startTransition(async () => {
          const result = await assignProgramMentorAction({ programId, mentorId, isLead });
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Mentor assigned."); setMentorId(""); router.refresh(); }
        })}>
        Assign
      </Button>
    </div>
  );
}

export function ProgramApplicationControls({ applicationId, status }: { applicationId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  const router = useRouter();
  const editable = !["ACCEPTED", "REJECTED"].includes(status);
  const act = (decision: "start_review" | "accept" | "reject" | "waitlist") => {
    startTransition(async () => {
      const result = await decideProgramApplicationAction({ applicationId, decision, note: note || undefined });
      const error = err(result);
      if (error) toast.error(error);
      else { toast.success(`Application ${decision === "accept" ? "accepted — participant enrolled" : decision}.`); router.refresh(); }
    });
  };
  return (
    <div className="space-y-2">
      {editable ? (
        <>
          <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Review note (required for reject)" className="text-xs" aria-label="Review note" />
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending} onClick={() => act("start_review")}>Review</Button>
            <Button type="button" size="sm" className="h-7 px-2 text-xs" disabled={pending} onClick={() => act("accept")}>Accept + enroll</Button>
            <Button type="button" size="sm" variant="secondary" className="h-7 px-2 text-xs" disabled={pending} onClick={() => act("waitlist")}>Waitlist</Button>
            <Button type="button" size="sm" variant="destructive" className="h-7 px-2 text-xs" disabled={pending} onClick={() => act("reject")}>Reject</Button>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Decided.</p>
      )}
    </div>
  );
}

// --- Notes + assignments (mentor workspace) -----------------------------------

export function CreateNoteForm({ programId, students }: { programId: string; students: { id: string; label: string }[] }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      formData.append("programId", programId);
      startTransition(async () => {
        const result = await createNoteAction(formData);
        const error = err(result);
        if (error) toast.error(error);
        else { toast.success("Note saved."); (event.target as HTMLFormElement).reset?.(); router.refresh(); }
      });
    }}>
      <div className="space-y-1"><Label htmlFor="note-student" className="text-xs">Student</Label>
        <select id="note-student" name="studentId" className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm">
          {students.map((student) => <option key={student.id} value={student.id}>{student.label}</option>)}
        </select>
      </div>
      <div className="space-y-1"><Label htmlFor="note-visibility" className="text-xs">Visibility</Label>
        <select id="note-visibility" name="visibility" className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm">
          <option value="MENTOR_PRIVATE">Private to me</option>
          <option value="STUDENT_VISIBLE">Student can read</option>
          <option value="ADMIN_VISIBLE">Admins only</option>
        </select>
      </div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="note-title" className="text-xs">Title</Label><Input id="note-title" name="title" required /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="note-body" className="text-xs">Note</Label><textarea id="note-body" name="body" required rows={3} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" /></div>
      <div><Button type="submit" size="sm" disabled={pending}>Save note</Button></div>
    </form>
  );
}

export function CreateMentorAssignmentForm({ programId, students }: { programId: string; students: { id: string; label: string }[] }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      formData.append("programId", programId);
      startTransition(async () => {
        const result = await createMentorAssignmentAction(formData);
        const error = err(result);
        if (error) toast.error(error);
        else { toast.success("Assignment created — the student was notified."); router.refresh(); }
      });
    }}>
      <div className="space-y-1"><Label htmlFor="ma-student" className="text-xs">Student</Label>
        <select id="ma-student" name="studentId" className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm">
          {students.map((student) => <option key={student.id} value={student.id}>{student.label}</option>)}
        </select>
      </div>
      <div className="space-y-1"><Label htmlFor="ma-due" className="text-xs">Due (optional)</Label><Input id="ma-due" name="dueDate" type="date" /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="ma-title" className="text-xs">Title</Label><Input id="ma-title" name="title" required /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="ma-instructions" className="text-xs">Instructions</Label><textarea id="ma-instructions" name="instructions" required rows={3} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" /></div>
      <div className="sm:col-span-2"><Button type="submit" size="sm" disabled={pending}>Assign</Button></div>
    </form>
  );
}

export function MentorAssignmentRowControls({ assignmentId, status, isMentor }: { assignmentId: string; status: string; isMentor: boolean }) {
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState("");
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-end gap-2">
      {isMentor && (status === "SUBMITTED" || status === "IN_PROGRESS" || status === "ASSIGNED") ? (
        <>
          <Input value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Feedback (marks reviewed)" className="w-64 text-xs" aria-label="Feedback" />
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending || feedback.trim().length < 3}
            onClick={() => startTransition(async () => {
              const result = await updateMentorAssignmentAction({ assignmentId, feedback });
              const error = err(result);
              if (error) toast.error(error);
              else { toast.success("Feedback recorded."); router.refresh(); }
            })}>
            Review
          </Button>
        </>
      ) : null}
      {!isMentor && ["ASSIGNED", "IN_PROGRESS"].includes(status) ? (
        <>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending}
            onClick={() => startTransition(async () => {
              const result = await updateMentorAssignmentAction({ assignmentId, asStudent: true, status: "IN_PROGRESS" });
              const error = err(result);
              if (error) toast.error(error);
              else router.refresh();
            })}>
            Mark in progress
          </Button>
          <Button type="button" size="sm" className="h-7 px-2 text-xs" disabled={pending}
            onClick={() => startTransition(async () => {
              const result = await updateMentorAssignmentAction({ assignmentId, asStudent: true, status: "SUBMITTED" });
              const error = err(result);
              if (error) toast.error(error);
              else { toast.success("Submitted to your mentor."); router.refresh(); }
            })}>
            Submit
          </Button>
        </>
      ) : null}
    </div>
  );
}

// --- Appointments ----------------------------------------------------------------

export function BookAppointmentButton({ mentorId, startUtc, timezone, topic }: { mentorId: string; startUtc: string; timezone: string; topic: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button type="button" size="sm" className="h-7 px-2 text-xs" disabled={pending || topic.trim().length < 5}
      onClick={() => startTransition(async () => {
        const result = await bookAppointmentAction({ mentorId, startUtc, timezone, topic });
        const error = err(result);
        if (error) toast.error(error);
        else { toast.success("Request sent — the mentor will confirm."); router.refresh(); }
      })}>
      {pending ? "Booking…" : "Request"}
    </Button>
  );
}

export function AppointmentControls({ appointmentId, status, role }: { appointmentId: string; status: string; role: "mentor" | "student" }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const run = (kind: string, note?: string) => {
    startTransition(async () => {
      const result = role === "mentor"
        ? await mentorAppointmentActionAction({ appointmentId, action: kind as "confirm", mentorNote: note })
        : await studentAppointmentActionAction({ appointmentId, action: kind as "cancel", reason: note });
      const error = err(result);
      if (error) toast.error(error);
      else { toast.success(`Appointment ${kind}.`); router.refresh(); }
    });
  };
  if (role === "mentor") {
    return (
      <div className="flex flex-wrap gap-1.5">
        {status === "REQUESTED" ? <>
          <Button type="button" size="sm" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("confirm")}>Confirm</Button>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("reject")}>Reject</Button>
        </> : null}
        {status === "CONFIRMED" || status === "RESCHEDULED" ? <>
          <Button type="button" size="sm" variant="secondary" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("complete")}>Complete</Button>
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending} onClick={() => run("no_show")}>No-show</Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" disabled={pending} onClick={() => run("cancel")}>Cancel</Button>
        </> : null}
      </div>
    );
  }
  return (
    <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" disabled={pending || !["REQUESTED", "CONFIRMED", "RESCHEDULED"].includes(status)}
      onClick={() => {
        if (!window.confirm("Cancel this appointment? Cancellations close 12h before the session.")) return;
        run("cancel");
      }}>
      Cancel
    </Button>
  );
}

export function AvailabilityEditor({ initial, timezone }: { initial: { weekday: number; startTime: string; endTime: string; slotMinutes: number; bufferMinutes: number; minNoticeHours: number; maxWindowDays: number }[]; timezone: string }) {
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState(initial.length > 0 ? initial : [{ weekday: 1, startTime: "09:00", endTime: "12:00", slotMinutes: 30, bufferMinutes: 0, minNoticeHours: 24, maxWindowDays: 30 }]);
  const [tz, setTz] = useState(timezone);
  const router = useRouter();
  const update = (index: number, patch: Partial<(typeof rows)[number]>) => setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="availability-tz" className="text-xs">Timezone (IANA)</Label>
        <Input id="availability-tz" value={tz} onChange={(event) => setTz(event.target.value)} className="w-64 font-mono" />
      </div>
      {rows.map((row, index) => (
        <div key={index} className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3">
          <div className="space-y-1"><Label className="text-xs">Day</Label>
            <select value={row.weekday} onChange={(event) => update(index, { weekday: Number(event.target.value) })} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" aria-label="Weekday">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, dayIndex) => <option key={label} value={dayIndex}>{label}</option>)}
            </select>
          </div>
          <div className="space-y-1"><Label className="text-xs">From</Label><Input type="time" value={row.startTime} onChange={(event) => update(index, { startTime: event.target.value })} className="w-24" aria-label="Start time" /></div>
          <div className="space-y-1"><Label className="text-xs">To</Label><Input type="time" value={row.endTime} onChange={(event) => update(index, { endTime: event.target.value })} className="w-24" aria-label="End time" /></div>
          <div className="space-y-1"><Label className="text-xs">Slot (min)</Label><Input type="number" min={15} max={240} value={row.slotMinutes} onChange={(event) => update(index, { slotMinutes: Number(event.target.value) })} className="w-16" aria-label="Slot minutes" /></div>
          <div className="space-y-1"><Label className="text-xs">Buffer</Label><Input type="number" min={0} max={120} value={row.bufferMinutes} onChange={(event) => update(index, { bufferMinutes: Number(event.target.value) })} className="w-16" aria-label="Buffer minutes" /></div>
          <div className="space-y-1"><Label className="text-xs">Min notice (h)</Label><Input type="number" min={1} max={336} value={row.minNoticeHours} onChange={(event) => update(index, { minNoticeHours: Number(event.target.value) })} className="w-16" aria-label="Minimum notice hours" /></div>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove</Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setRows((current) => [...current, { weekday: 1, startTime: "14:00", endTime: "16:00", slotMinutes: 30, bufferMinutes: 0, minNoticeHours: 24, maxWindowDays: 30 }])}>Add rule</Button>
        <Button type="button" size="sm" disabled={pending || rows.length === 0}
          onClick={() => startTransition(async () => {
            const formData = new FormData();
            formData.append("rules", JSON.stringify(rows));
            formData.append("timezone", tz);
            const result = await saveAvailabilityAction(formData);
            const error = err(result);
            if (error) toast.error(error);
            else { toast.success("Availability saved."); router.refresh(); }
          })}>
          Save availability
        </Button>
      </div>
      <BlackoutForm />
    </div>
  );
}

function BlackoutForm() {
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState("");
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3">
      <div className="space-y-1"><Label htmlFor="blackout-date" className="text-xs">Unavailable date</Label><Input id="blackout-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div>
      <Button type="button" size="sm" variant="outline" disabled={pending || date === ""}
        onClick={() => startTransition(async () => {
          const result = await addExceptionAction({ date, kind: "UNAVAILABLE" });
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Date blocked."); setDate(""); router.refresh(); }
        })}>
        Block date
      </Button>
    </div>
  );
}

// --- Programs (student) -----------------------------------------------------------

export function ApplyToProgramButton({ programId, open }: { programId: string; open: boolean }) {
  const [pending, startTransition] = useTransition();
  const [motivation, setMotivation] = useState("");
  const router = useRouter();
  return (
    <div className="space-y-2">
      <textarea value={motivation} onChange={(event) => setMotivation(event.target.value)} rows={3} placeholder="Why is this program right for you? (min 30 characters)" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" aria-label="Application motivation" />
      <Button type="button" size="sm" disabled={pending || !open || motivation.trim().length < 30}
        onClick={() => startTransition(async () => {
          const result = await applyToProgramAction(programId, motivation);
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Application submitted — you will be notified."); setMotivation(""); router.refresh(); }
        })}>
        Submit application
      </Button>
      {!open ? <p className="text-xs text-muted-foreground">Applications are closed for this program.</p> : null}
    </div>
  );
}

export function FeedbackForm({ instructorId, experienceType, courseId, programId }: { instructorId: string; experienceType: "COURSE" | "PROGRAM"; courseId?: string; programId?: string }) {
  const [pending, startTransition] = useTransition();
  const [ratings, setRatings] = useState({ clarity: 5, helpfulness: 5, organization: 5, responsiveness: 5 });
  const [comment, setComment] = useState("");
  const router = useRouter();
  const submit = () => {
    const formData = new FormData();
    formData.append("instructorId", instructorId);
    formData.append("experienceType", experienceType);
    if (courseId) formData.append("courseId", courseId);
    if (programId) formData.append("programId", programId);
    Object.entries(ratings).forEach(([key, value]) => formData.append(key, String(value)));
    formData.append("comment", comment);
    startTransition(async () => {
      const { submitFeedbackAction } = await import("@/modules/instructors/actions");
      const result = await submitFeedbackAction(formData);
      const error = err(result);
      if (error) toast.error(error);
      else { toast.success("Thank you — feedback goes through moderation before publication."); setComment(""); router.refresh(); }
    });
  };
  const ratingFields: { key: keyof typeof ratings; label: string }[] = [
    { key: "clarity", label: "Teaching clarity" },
    { key: "helpfulness", label: "Helpfulness" },
    { key: "organization", label: "Organization" },
    { key: "responsiveness", label: "Responsiveness" },
  ];
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {ratingFields.map((field) => (
          <div key={field.key} className="space-y-1">
            <Label htmlFor={`fb-${field.key}`} className="text-xs">{field.label} (1-5)</Label>
            <Input id={`fb-${field.key}`} type="number" min={1} max={5} value={ratings[field.key]} onChange={(event) => setRatings((current) => ({ ...current, [field.key]: Number(event.target.value) }))} />
          </div>
        ))}
      </div>
      <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={3} placeholder="What worked well, what could improve? (min 10 characters)" className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" aria-label="Written feedback" />
      <Button type="button" size="sm" disabled={pending || comment.trim().length < 10} onClick={submit}>{pending ? "Sending…" : "Send feedback"}</Button>
    </div>
  );
}

// --- Compensation ------------------------------------------------------------------

export function AgreementStatusControls({ agreementId, status }: { agreementId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-1.5">
      {status === "DRAFT" ? <Button type="button" size="sm" className="h-7 px-2 text-xs" disabled={pending}
        onClick={() => startTransition(async () => {
          const result = await setAgreementStatusAction({ agreementId, status: "ACTIVE" });
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Agreement activated."); router.refresh(); }
        })}>Activate</Button> : null}
      {status === "ACTIVE" ? <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending}
        onClick={() => startTransition(async () => {
          const result = await setAgreementStatusAction({ agreementId, status: "SUSPENDED" });
          const error = err(result);
          if (error) toast.error(error);
          else router.refresh();
        })}>Suspend</Button> : null}
      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending}
        onClick={() => startTransition(async () => {
          const result = await recomputeCompensationAction(agreementId);
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Records computed from verified payments."); router.refresh(); }
        })}>Recompute records</Button>
    </div>
  );
}
