"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createSessionDiscussionAction, markAttendanceAction, promoteWaitlistAction, removeResourceAction, upsertRecordingAction,
} from "@/modules/live/actions";

export interface AttendeeRow {
  userId: string;
  name: string | null;
  email: string;
  status: string;
  waitlistPosition: number | null;
  attendanceStatus: string | null;
}

/** Instructor attendee/attendance manager (client) — every change audited server-side. */
export function AttendanceManager({ sessionId, rows }: { sessionId: string; rows: AttendeeRow[] }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const mark = (userId: string, status: "ATTENDED" | "PARTIAL" | "ABSENT") => {
    startTransition(async () => {
      const result = await markAttendanceAction({ sessionId, userId, status });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(result.data.corrected ? "Attendance corrected (audited)." : "Attendance recorded.");
      router.refresh();
    });
  };

  if (rows.length === 0) {
    return <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No registrations yet — attendance rows appear as students register.</p>;
  }

  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
          <div>
            <span className="font-medium">{row.name ?? row.email}</span>
            <span className="ml-2 text-xs text-muted-foreground">{row.email}</span>
            <span className="ml-2 text-xs text-muted-foreground">
              {row.status === "WAITLISTED" ? `waitlist #${row.waitlistPosition}` : row.status.toLowerCase()}
              {row.attendanceStatus ? ` · attendance: ${row.attendanceStatus.toLowerCase()}` : ""}
            </span>
          </div>
          <div className="flex gap-1.5">
            {(["ATTENDED", "PARTIAL", "ABSENT"] as const).map((status) => (
              <Button
                key={status}
                type="button"
                size="sm"
                variant={row.attendanceStatus === status ? "default" : "outline"}
                className="h-7 px-2 text-xs"
                disabled={pending}
                onClick={() => mark(row.userId, status)}
              >
                {status === "ATTENDED" ? "Attended" : status === "PARTIAL" ? "Partial" : "Absent"}
              </Button>
            ))}
            {row.status === "WAITLISTED" ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 px-2 text-xs"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    const result = await promoteWaitlistAction(sessionId);
                    if (!result.ok) {
                      toast.error(result.error.message);
                      return;
                    }
                    toast.success(result.data.promoted ? "Earliest waitlisted student promoted." : "No waitlisted student to promote (or session full).");
                    router.refresh();
                  });
                }}
              >
                Promote waitlist
              </Button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Resource + replay manager (client): file upload via the validated API, links, replay metadata. */
export function MaterialManager({
  sessionId,
  canUploadFiles,
  recording,
}: {
  sessionId: string;
  canUploadFiles: boolean;
  recording: { title: string; status: string; accessLevel: string; description: string | null; url: string | null } | null;
}) {
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("PDF");
  const [externalUrl, setExternalUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [replayTitle, setReplayTitle] = useState(recording?.title ?? "");
  const [replayUrl, setReplayUrl] = useState(recording?.url ?? "");
  const [replayStatus, setReplayStatus] = useState(recording?.status ?? "NOT_AVAILABLE");
  const [replayAccess, setReplayAccess] = useState(recording?.accessLevel ?? "SESSION_ACCESS");
  const [replayDescription, setReplayDescription] = useState(recording?.description ?? "");
  const router = useRouter();

  const addResource = () => {
    startTransition(async () => {
      const form = new FormData();
      form.set("sessionId", sessionId);
      form.set("title", title);
      form.set("kind", kind);
      if (kind === "EXTERNAL_LINK") form.set("externalUrl", externalUrl);
      else if (file) form.set("file", file);
      const response = await fetch("/api/live/resources/upload", { method: "POST", body: form });
      const body = (await response.json()) as { ok: boolean; error?: { message: string } };
      if (!response.ok || !body.ok) {
        toast.error(body.error?.message ?? "Upload failed.");
        return;
      }
      toast.success("Resource published to registered participants.");
      setTitle("");
      setExternalUrl("");
      setFile(null);
      router.refresh();
    });
  };

  const saveReplay = () => {
    startTransition(async () => {
      const result = await upsertRecordingAction({
        sessionId,
        title: replayTitle,
        description: replayDescription || null,
        url: replayUrl || null,
        provider: null,
        status: replayStatus as "AVAILABLE",
        accessLevel: replayAccess as "SESSION_ACCESS",
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(replayStatus === "AVAILABLE" ? "Replay published — registrants notified." : "Replay updated.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <section aria-label="Add resource" className="rounded-xl border border-border bg-surface p-4">
        <h3 className="mb-3 text-sm font-semibold">Add resource</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="resource-title">Title</Label>
            <Input id="resource-title" value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="resource-kind">Kind</Label>
            <select id="resource-kind" value={kind} onChange={(event) => setKind(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              {["PDF", "SLIDES", "WORKSHEET", "IMAGE", "EXTERNAL_LINK", "OUTLINE", "ASSIGNMENT"].map((item) => (
                <option key={item} value={item}>{item.replaceAll("_", " ").toLowerCase()}</option>
              ))}
            </select>
          </div>
          {kind === "EXTERNAL_LINK" ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="resource-url">Approved https link</Label>
              <Input id="resource-url" type="url" value={externalUrl} onChange={(event) => setExternalUrl(event.target.value)} placeholder="https://…" />
            </div>
          ) : (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="resource-file">File (PDF/PNG/JPEG/WebP/TXT, max 10 MB)</Label>
              <Input id="resource-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
              {!canUploadFiles ? (
                <p className="text-xs text-amber-500">File storage is not configured on this deployment — use an approved external link.</p>
              ) : null}
            </div>
          )}
        </div>
        <Button type="button" size="sm" className="mt-3" disabled={pending || title.trim().length < 2} onClick={addResource}>
          {pending ? "Publishing…" : "Publish resource"}
        </Button>
      </section>

      <section aria-label="Replay" className="rounded-xl border border-border bg-surface p-4">
        <h3 className="mb-3 text-sm font-semibold">Replay</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="replay-title">Replay title</Label>
            <Input id="replay-title" value={replayTitle} onChange={(event) => setReplayTitle(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="replay-url">Recording URL (https)</Label>
            <Input id="replay-url" type="url" value={replayUrl} onChange={(event) => setReplayUrl(event.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="replay-status">Publication status</Label>
            <select id="replay-status" value={replayStatus} onChange={(event) => setReplayStatus(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              {["NOT_AVAILABLE", "PROCESSING", "AVAILABLE", "RESTRICTED", "REMOVED"].map((item) => (
                <option key={item} value={item}>{item.replaceAll("_", " ").toLowerCase()}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="replay-access">Access</Label>
            <select id="replay-access" value={replayAccess} onChange={(event) => setReplayAccess(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              {["SESSION_ACCESS", "COURSE_ONLY", "MEMBERS", "PUBLIC"].map((item) => (
                <option key={item} value={item}>{item.replaceAll("_", " ").toLowerCase()}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="replay-description">Description</Label>
            <Input id="replay-description" value={replayDescription} onChange={(event) => setReplayDescription(event.target.value)} />
          </div>
        </div>
        <Button type="button" size="sm" className="mt-3" disabled={pending || replayTitle.trim().length < 2} onClick={saveReplay}>
          {pending ? "Saving…" : "Save replay"}
        </Button>
      </section>
    </div>
  );
}

export function ResourceDeleteButton({ resourceId, sessionId }: { resourceId: string; sessionId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-7 px-2 text-xs text-destructive"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await removeResourceAction({ resourceId, sessionId });
          if (!result.ok) {
            toast.error(result.error.message);
            return;
          }
          toast.success("Resource removed.");
          router.refresh();
        });
      }}
    >
      Remove
    </Button>
  );
}

/** Linked-discussion creator (client) — reuses the Phase 10 community service. */
export function DiscussionCreator({ sessionId, spaces, linkedThreadId }: { sessionId: string; spaces: { id: string; name: string }[]; linkedThreadId: string | null }) {
  const [pending, startTransition] = useTransition();
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? "");
  const router = useRouter();

  if (linkedThreadId) {
    return (
      <p className="text-sm text-muted-foreground">
        Linked discussion: <a href={`/community/discussions/${linkedThreadId}`} className="text-primary underline-offset-4 hover:underline">open thread</a>
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        <span className="mb-1 block text-muted-foreground">Create Q&amp;A thread in space</span>
        <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)} aria-label="Discussion space" className="rounded-md border border-border bg-background px-3 py-1.5 text-sm">
          {spaces.map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}
        </select>
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending || spaces.length === 0}
        onClick={() => {
          startTransition(async () => {
            const result = await createSessionDiscussionAction({ sessionId, spaceId });
            if (!result.ok) {
              toast.error(result.error.message);
              return;
            }
            toast.success("Discussion thread created and linked to the session.");
            router.refresh();
          });
        }}
      >
        {pending ? "Creating…" : "Create discussion"}
      </Button>
    </div>
  );
}
