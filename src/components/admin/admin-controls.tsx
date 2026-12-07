"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addAdminNoteAction, decideApprovalAction, reviewSecurityEventAction, sendAnnouncementAction, setSettingAction, upsertFlagAction } from "@/modules/admin/actions";

/** Phase 14 client controls — thin wrappers; services own authorization + audit. */

function err(result: { ok: boolean; error?: { message?: string } }): string | null {
  return result.ok ? null : (result.error?.message ?? "Something went wrong.");
}

export function ApprovalRequestControls({ requestId, requesterEmail, viewerEmail }: { requestId: string; requesterEmail: string; viewerEmail: string | null }) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  const router = useRouter();
  const isSelf = viewerEmail === requesterEmail;
  const act = (approve: boolean) => {
    startTransition(async () => {
      const result = await decideApprovalAction({ requestId, approve, note: note || undefined });
      const error = err(result);
      if (error) toast.error(error);
      else { toast.success(approve ? "Request approved." : "Request rejected."); router.refresh(); }
    });
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Decision note" className="w-56" aria-label="Decision note" />
      <Button type="button" size="sm" disabled={pending || isSelf} onClick={() => act(true)}>Approve</Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => act(false)}>Reject</Button>
      {isSelf ? <span className="text-xs text-muted-foreground">You requested this — a different admin must decide.</span> : null}
    </div>
  );
}

export function AdminNoteForm({ userId }: { userId: string }) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");
  const router = useRouter();
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await addAdminNoteAction({ userId, note });
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Note recorded (audited)."); setNote(""); router.refresh(); }
        });
      }}
    >
      <Label htmlFor="admin-note" className="text-xs">Internal administrative note (ADMIN+ only, audited)</Label>
      <Textarea id="admin-note" value={note} onChange={(event) => setNote(event.target.value)} rows={2} className="text-sm" />
      <Button type="submit" size="sm" disabled={pending || note.trim().length < 3}>Add note</Button>
    </form>
  );
}

export function SecurityEventControls({ eventId, reviewed }: { eventId: string; reviewed: boolean }) {
  const [pending, startTransition] = useTransition();
  const [notes, setNotes] = useState("");
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-end gap-2">
      {!reviewed ? (
        <>
          <Input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Investigation notes" className="w-56" aria-label="Investigation notes" />
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending}
            onClick={() => startTransition(async () => {
              const result = await reviewSecurityEventAction({ eventId, notes: notes || undefined });
              const error = err(result);
              if (error) toast.error(error);
              else { toast.success("Marked reviewed."); router.refresh(); }
            })}>
            Mark reviewed
          </Button>
          <Button type="button" size="sm" variant="destructive" className="h-7 px-2 text-xs" disabled={pending}
            onClick={() => startTransition(async () => {
              const result = await reviewSecurityEventAction({ eventId, notes: notes || undefined, escalate: true });
              const error = err(result);
              if (error) toast.error(error);
              else { toast.success("Escalated to HIGH."); router.refresh(); }
            })}>
            Escalate
          </Button>
        </>
      ) : (
        <span className="text-xs text-muted-foreground">Reviewed.</span>
      )}
    </div>
  );
}

export function AnnouncementForm({ emailConfigured }: { emailConfigured: boolean }) {
  const [pending, startTransition] = useTransition();
  const [audience, setAudience] = useState<"ALL" | "STUDENTS" | "INSTRUCTORS" | "ACTIVE_SUBSCRIBERS">("ALL");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [estimate, setEstimate] = useState<number | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const router = useRouter();
  const estimate_ = async () => {
    const { estimateAudienceAction } = await import("@/modules/admin/actions");
    const result = await estimateAudienceAction(audience);
    if (result.ok) setEstimate(result.data.count);
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await sendAnnouncementAction({ audience, title, message, confirmed });
          const error = err(result);
          if (error) toast.error(error);
          else if (result.ok) {
            toast.success(`Announcement recorded for ${result.data.recipients} recipient(s)${result.data.emailSkipped ? " — email not configured, in-app only" : ""}.`);
            setTitle(""); setMessage(""); setConfirmed(false); setEstimate(null); router.refresh();
          }
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="audience" className="text-xs">Audience</Label>
        <select id="audience" value={audience} onChange={(event) => setAudience(event.target.value as "ALL")} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
          <option value="ALL">All active users</option>
          <option value="STUDENTS">Students & members</option>
          <option value="INSTRUCTORS">Instructors & mentors</option>
          <option value="ACTIVE_SUBSCRIBERS">Active subscribers</option>
        </select>
      </div>
      <div className="space-y-1"><Label htmlFor="ann-title" className="text-xs">Title</Label><Input id="ann-title" value={title} onChange={(event) => setTitle(event.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="ann-message" className="text-xs">Message</Label><Textarea id="ann-message" value={message} onChange={(event) => setMessage(event.target.value)} rows={3} /></div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={estimate_}>Estimate recipients</Button>
        {estimate !== null ? <span className="text-xs text-muted-foreground">{estimate} recipient(s) will receive this</span> : null}
      </div>
      {!emailConfigured ? <p className="text-xs text-amber-300">Email transport is not configured — announcements are delivered in-app only. This is stated honestly; no email is claimed to be sent.</p> : null}
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="size-3.5" />
        Confirm sending to the selected audience (rate limit: one per 10 minutes)
      </label>
      <Button type="submit" size="sm" disabled={pending || !confirmed || title.trim().length < 3 || message.trim().length < 10}>Send announcement</Button>
    </form>
  );
}

export function SettingEditor({ settingKey, value, valueType, critical }: { settingKey: string; value: string; valueType: string; critical?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [input, setInput] = useState(value);
  const [confirmation, setConfirmation] = useState("");
  const router = useRouter();
  const save = () => {
    startTransition(async () => {
      const result = await setSettingAction({ key: settingKey, value: input, criticalConfirmation: critical ? confirmation : undefined });
      const error = err(result);
      if (error) toast.error(error);
      else { toast.success("Setting saved (audited)."); router.refresh(); }
    });
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      {valueType === "bool" ? (
        <select value={input} onChange={(event) => setInput(event.target.value)} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" aria-label={settingKey}>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : (
        <Input value={input} onChange={(event) => setInput(event.target.value)} className="w-64" aria-label={settingKey} />
      )}
      {critical ? <Input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Type CONFIRM" className="w-32 font-mono" aria-label="Critical confirmation" /> : null}
      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending || input === value || (critical && confirmation !== "CONFIRM")} onClick={save}>Save</Button>
    </div>
  );
}

export function CreateFlagForm() {
  const [pending, startTransition] = useTransition();
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const router = useRouter();
  const validKey = /^[a-z0-9_.-]{3,60}$/.test(key);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!validKey) return;
        startTransition(async () => {
          const result = await upsertFlagAction({ key, description: description.trim() || undefined, enabled: false, roles: [] });
          const error = err(result);
          if (error) toast.error(error);
          else {
            toast.success("Flag created disabled — enable it when the code path is ready.");
            setKey("");
            setDescription("");
            router.refresh();
          }
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="new-flag-key" className="text-xs">Key</Label>
        <Input id="new-flag-key" value={key} onChange={(event) => setKey(event.target.value.trim().toLowerCase())} placeholder="community.new-feed" className="w-56 font-mono" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="new-flag-description" className="text-xs">Description</Label>
        <Input id="new-flag-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What this flag controls" className="w-64" />
      </div>
      <Button type="submit" size="sm" variant="outline" className="h-8 px-3 text-xs" disabled={pending || !validKey}>
        Create flag
      </Button>
    </form>
  );
}

export function FlagEditor({ flagKey, enabled, roles }: { flagKey: string; enabled: boolean; roles: string[] }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState(enabled);
  const [selectedRoles, setSelectedRoles] = useState<string[]>(roles);
  const [confirmation, setConfirmation] = useState("");
  const router = useRouter();
  const ALL_ROLES = ["STUDENT", "MEMBER", "MENTOR", "INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN"];
  const needsConfirm = state && !enabled;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Button type="button" size="sm" variant={state ? "default" : "outline"} className="h-7 px-2 text-xs"
        onClick={() => setState((current) => !current)}>
        {state ? "Enabled" : "Disabled"}
      </Button>
      <div className="flex flex-wrap gap-1.5">
        {ALL_ROLES.map((role) => (
          <label key={role} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <input type="checkbox" checked={selectedRoles.includes(role)} onChange={(event) => setSelectedRoles((current) => event.target.checked ? [...current, role] : current.filter((row) => row !== role))} className="size-3" />
            {role.toLowerCase()}
          </label>
        ))}
      </div>
      {needsConfirm ? <Input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Type CONFIRM" className="w-28 font-mono" aria-label="Enable confirmation" /> : null}
      <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending || (needsConfirm && confirmation !== "CONFIRM")}
        onClick={() => startTransition(async () => {
          const result = await upsertFlagAction({ key: flagKey, enabled: state, roles: selectedRoles, criticalConfirmation: needsConfirm ? confirmation : undefined });
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Flag saved (audited)."); router.refresh(); }
        })}>
        Save
      </Button>
    </div>
  );
}
