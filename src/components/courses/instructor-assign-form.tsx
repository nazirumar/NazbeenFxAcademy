"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";
import {
  assignInstructorAction,
  removeInstructorAssignmentAction,
} from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";

/** Assign form (with course/instructor selects) or unassign button. */
export function InstructorAssignForm(
  props:
    | { courses: { id: string; title: string }[]; instructors: { id: string; name: string }[]; unassignAssignmentId?: undefined }
    | { unassignAssignmentId: string; courses?: undefined; instructors?: undefined },
) {
  const isUnassign = Boolean(props.unassignAssignmentId);
  const [state, formAction, pending] = useActionState(
    isUnassign ? removeInstructorAssignmentAction : assignInstructorAction,
    idleFormState,
  );

  if (isUnassign) {
    return (
      <form action={formAction} className="inline-flex items-center gap-2">
        <input type="hidden" name="assignmentId" value={props.unassignAssignmentId} />
        {state.message ? <span className="text-xs text-destructive">{state.message}</span> : null}
        <Button type="submit" size="sm" variant="ghost" disabled={pending}>
          {pending ? "Removing…" : "Unassign"}
        </Button>
      </form>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className={`text-xs ${state.status === "error" ? "text-destructive" : "text-success"}`}>
          {state.message}
        </p>
      ) : null}
      <div>
        <FieldLabel htmlFor="assign-course">Course</FieldLabel>
        <select id="assign-course" name="courseId" className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
          {props.courses?.map((course) => (
            <option key={course.id} value={course.id}>{course.title}</option>
          ))}
        </select>
      </div>
      <div>
        <FieldLabel htmlFor="assign-instructor">Instructor</FieldLabel>
        <select id="assign-instructor" name="instructorId" className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
          {props.instructors?.map((instructor) => (
            <option key={instructor.id} value={instructor.id}>{instructor.name}</option>
          ))}
        </select>
      </div>
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Assigning…" : "Assign"}</Button>
    </form>
  );
}
