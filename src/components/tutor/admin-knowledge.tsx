"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Play, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { addTextSourceAction, processSourceAction, removeSourceAction, setSourceApprovalAction, syncPublishedLessonsAction, uploadDocumentSourceAction } from "@/modules/tutor/actions";
import { idleFormState } from "@/types/actions";

/**
 * Admin knowledge management (Phase 09): register text/uploaded sources,
 * approve/reject, process (extract→chunk→index), re-index, remove. Statuses
 * PENDING/PROCESSING/READY/FAILED/ARCHIVED are shown truthfully — sources
 * are only searchable once READY.
 */

const selectClass = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground";

const STATUS_TONE: Record<string, string> = {
  PENDING: "bg-secondary text-muted-foreground",
  PROCESSING: "bg-warning/15 text-warning",
  READY: "bg-success/15 text-success",
  FAILED: "bg-destructive/15 text-destructive",
  ARCHIVED: "bg-secondary text-muted-foreground",
};

export function AddSourceForms({ courses }: { courses: { id: string; title: string }[] }) {
  const router = useRouter();
  const [textState, textAction, textPending] = useActionState(addTextSourceAction, idleFormState);
  const [uploadState, uploadAction, uploadPending] = useActionState(uploadDocumentSourceAction, idleFormState);
  const [syncPending, startSync] = useTransition();

  const sync = () => {
    startSync(async () => {
      const result = await syncPublishedLessonsAction();
      if (result.ok) {
        toast.success(`${result.data.registered} lesson source(s) registered, ${result.data.requeued} existing re-approved.`);
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={sync} disabled={syncPending}>
          {syncPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-3.5" aria-hidden="true" />} Sync published lessons
        </Button>
        <span className="text-xs text-muted-foreground">Registers/re-approves one knowledge source per published lesson.</span>
      </div>

      <Card>
        <CardContent className="p-5">
          <h3 className="text-sm font-semibold text-foreground">Add a text source</h3>
          <form action={textAction} className="mt-3 space-y-3">
            {textState.status === "error" ? <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">{textState.message}</p> : null}
            {textState.status === "success" ? <p className="rounded-lg border border-success/40 bg-success/10 px-4 py-2.5 text-sm text-success">{textState.message}</p> : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="src-title">Title</FieldLabel>
                <Input id="src-title" name="title" required minLength={3} maxLength={200} />
              </Field>
              <Field>
                <FieldLabel htmlFor="src-type">Type</FieldLabel>
                <select id="src-type" name="sourceType" className={selectClass} defaultValue="NOTE">
                  <option value="NOTE">Academy note</option>
                  <option value="ARTICLE">Article</option>
                  <option value="EXTERNAL">External reference</option>
                  <option value="INSTRUCTOR">Instructor material</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="src-access">Access level</FieldLabel>
                <select id="src-access" name="accessLevel" className={selectClass} defaultValue="PUBLIC">
                  <option value="PUBLIC">Public</option>
                  <option value="ENROLLED">Enrolled students</option>
                  <option value="PREMIUM">Premium students</option>
                </select>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="src-url">External URL (external sources only)</FieldLabel>
              <Input id="src-url" name="externalUrl" type="url" placeholder="https://…" />
            </Field>
            <Field>
              <FieldLabel htmlFor="src-content">Content</FieldLabel>
              <textarea id="src-content" name="content" required minLength={50} rows={5} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" placeholder="Paste the educational text to index…" />
            </Field>
            <Button type="submit" disabled={textPending}>{textPending ? "Registering…" : "Register source"}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5">
          <h3 className="text-sm font-semibold text-foreground">Upload a document</h3>
          <p className="mt-1 text-xs text-muted-foreground">TXT, Markdown, HTML or PDF (8 MB max). Bytes are validated, text is extracted at upload, and the document is registered as PENDING_APPROVAL — it never auto-indexes.</p>
          <form action={uploadAction} className="mt-3 space-y-3">
            {uploadState.status === "error" ? <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">{uploadState.message}</p> : null}
            {uploadState.status === "success" ? <p className="rounded-lg border border-success/40 bg-success/10 px-4 py-2.5 text-sm text-success">{uploadState.message}</p> : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="doc-title">Title</FieldLabel>
                <Input id="doc-title" name="title" required minLength={3} maxLength={200} />
              </Field>
              <Field>
                <FieldLabel htmlFor="doc-type">Type</FieldLabel>
                <select id="doc-type" name="sourceType" className={selectClass} defaultValue="PDF">
                  <option value="PDF">PDF</option>
                  <option value="NOTE">Academy note</option>
                  <option value="INSTRUCTOR">Instructor material</option>
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="doc-access">Access level</FieldLabel>
                <select id="doc-access" name="accessLevel" className={selectClass} defaultValue="PUBLIC">
                  <option value="PUBLIC">Public</option>
                  <option value="ENROLLED">Enrolled students</option>
                  <option value="PREMIUM">Premium students</option>
                </select>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="doc-file">Document</FieldLabel>
              <Input id="doc-file" name="file" type="file" accept=".txt,.md,.markdown,.html,.pdf" required />
            </Field>
            <Button type="submit" disabled={uploadPending}>{uploadPending ? "Extracting…" : "Upload & register"}</Button>
          </form>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">{courses.length} published course(s) available for lesson sync.</p>
    </div>
  );
}

export interface SourceRowView {
  id: string;
  title: string;
  sourceType: string;
  accessLevel: string;
  status: string;
  approval: string;
  chunkCount: number;
  contentVersion: number;
  error: string | null;
  createdAt: string;
  courseTitle: string | null;
}

export function SourceRow({ source }: { source: SourceRowView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const process = () => {
    startTransition(async () => {
      const result = await processSourceAction(source.id);
      if (result.ok) {
        toast.success(result.data.status === "READY" ? "Indexed — now searchable." : `Processing finished with status ${result.data.status}.`);
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const setApproval = (approval: "APPROVED" | "REJECTED" | "PENDING_APPROVAL") => {
    startTransition(async () => {
      const result = await setSourceApprovalAction(source.id, approval);
      if (result.ok) {
        toast.success(approval === "APPROVED" ? "Approved — process it to make it searchable." : approval === "REJECTED" ? "Rejected and removed from the index." : "Back to pending approval.");
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const remove = () => {
    startTransition(async () => {
      const result = await removeSourceAction(source.id);
      if (result.ok) {
        toast.success("Source removed — chunks cleaned up.");
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  return (
    <li className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{source.title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {source.sourceType.toLowerCase()} · {source.accessLevel.toLowerCase()} · v{source.contentVersion} · {source.chunkCount} chunk(s) · added {source.createdAt}
            {source.courseTitle ? ` · course: ${source.courseTitle}` : ""}
          </p>
          {source.error ? <p className="mt-1 text-xs text-destructive">Error: {source.error}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[source.status] ?? "bg-secondary"}`}>{source.status}</span>
          <Badge variant={source.approval === "APPROVED" ? "default" : "secondary"}>{source.approval.replace(/_/g, " ").toLowerCase()}</Badge>
          {source.approval !== "APPROVED" ? (
            <Button size="sm" onClick={() => setApproval("APPROVED")} disabled={pending}><Check className="size-3.5" aria-hidden="true" /> Approve</Button>
          ) : null}
          {source.approval === "APPROVED" ? (
            <Button size="sm" onClick={process} disabled={pending}>
              {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />} {source.status === "READY" ? "Re-index" : "Process"}
            </Button>
          ) : null}
          {source.approval === "PENDING_APPROVAL" ? (
            <Button size="sm" variant="outline" onClick={() => setApproval("REJECTED")} disabled={pending}><X className="size-3.5" aria-hidden="true" /> Reject</Button>
          ) : null}
          <ConfirmDialog
            trigger={<Button size="sm" variant="destructive"><Trash2 className="size-3.5" aria-hidden="true" /> Remove</Button>}
            title="Remove this knowledge source?"
            description="The source and all indexed chunks are permanently deleted."
            confirmLabel="Remove source"
            destructive
            onConfirm={async () => {
              remove();
              return { ok: true };
            }}
          />
        </div>
      </div>
    </li>
  );
}

export function NewSourceHint() {
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground">
      <Plus className="size-3.5" aria-hidden="true" /> Nothing is searchable until a source is approved AND processed to READY.
    </p>
  );
}
