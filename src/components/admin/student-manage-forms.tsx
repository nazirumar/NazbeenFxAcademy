"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { adminChangeRoleAction, adminChangeStatusAction } from "@/modules/admin/actions";
import { idleFormState } from "@/types/actions";
import { ROLES, ROLE_LABELS } from "@/modules/auth/roles";

/** Status management form (suspend / reactivate / ban) — permission-checked server-side. */
export function AdminStatusForm({
  targetId,
  currentStatus,
  canManage,
}: {
  targetId: string;
  currentStatus: string;
  canManage: boolean;
}) {
  const [state, formAction, pending] = useActionState(adminChangeStatusAction, idleFormState);
  const [status, setStatus] = useState(currentStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE");
  const [reason, setReason] = useState("");

  if (!canManage) {
    return (
      <p className="text-sm text-muted-foreground">
        Your role cannot manage this account&apos;s status.
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="targetId" value={targetId} />
      {state.status === "success" && state.message ? (
        <p role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          {state.message}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <Field>
        <FieldLabel htmlFor="status-select">New status</FieldLabel>
        <select
          id="status-select"
          name="status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
        >
          <option value="ACTIVE">ACTIVE — full access</option>
          <option value="SUSPENDED">SUSPENDED — sign-in blocked</option>
          <option value="BANNED">BANNED — permanent block</option>
        </select>
        <FieldError>{state.fieldErrors?.status?.[0]}</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="status-reason">Reason (recorded in the audit log)</FieldLabel>
        <Input
          id="status-reason"
          name="reason"
          type="text"
          placeholder="e.g. reported for signal spam"
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Applying…" : "Apply status change"}
      </Button>
      <p className="text-xs text-muted-foreground">
        The account is notified, and the change is written to the audit log with your identity.
      </p>
    </form>
  );
}

/** Role management form — role assignment requires SUPER_ADMIN (`users:promote`). */
export function AdminRoleForm({
  targetId,
  currentRole,
  canPromote,
}: {
  targetId: string;
  currentRole: string;
  canPromote: boolean;
}) {
  const [state, formAction, pending] = useActionState(adminChangeRoleAction, idleFormState);
  const [role, setRole] = useState(currentRole);
  const [reason, setReason] = useState("");

  if (!canPromote) {
    return (
      <p className="text-sm text-muted-foreground">
        Role assignment requires the <code className="font-mono text-xs">users:promote</code>{" "}
        permission (Super Admin only) — admins cannot change roles.
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="targetId" value={targetId} />
      {state.status === "success" && state.message ? (
        <p role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          {state.message}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <Field>
        <FieldLabel htmlFor="role-select">New role</FieldLabel>
        <select
          id="role-select"
          name="role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]} ({role})
            </option>
          ))}
        </select>
        <FieldError>{state.fieldErrors?.role?.[0]}</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="role-reason">Reason (recorded in the audit log)</FieldLabel>
        <Input
          id="role-reason"
          name="reason"
          type="text"
          placeholder="e.g. promoted to mentor"
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Applying…" : "Apply role change"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Rules enforced server-side: you cannot manage your own account, your rank must exceed the
        target&apos;s, and the last active Super Admin cannot be demoted.
      </p>
    </form>
  );
}
