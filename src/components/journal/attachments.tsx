"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { storageConfiguredClientNote } from "@/components/journal/storage-note";

/**
 * Screenshot upload/list/delete for a trade detail page. Uploads flow
 * through our API (magic-byte validated, ownership-checked, 5 MB cap);
 * private images are served only through the authenticated route.
 */
export function TradeAttachments({
  tradeId,
  screenshots,
  storageConfigured,
}: {
  tradeId: string;
  screenshots: { id: string; kind: string; createdAt: string; sizeBytes: number }[];
  storageConfigured: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const kindInput = useRef<HTMLSelectElement>(null);
  const [uploading, setUploading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const upload = async () => {
    const file = fileInput.current?.files?.[0];
    if (!file) {
      toast.error("Choose an image first.");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.set("tradeId", tradeId);
      body.set("kind", kindInput.current?.value ?? "CHART");
      body.set("file", file);
      const response = await fetch("/api/journal/attachments", { method: "POST", body });
      const result = (await response.json()) as { ok: boolean; error?: { message: string } };
      if (!result.ok) {
        toast.error(result.error?.message ?? "The upload failed.");
        return;
      }
      toast.success("Screenshot attached.");
      if (fileInput.current) fileInput.current.value = "";
      setReloadKey((key) => key + 1);
      window.location.reload();
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: string) => {
    const response = await fetch(`/api/journal/attachments/${id}`, { method: "DELETE" });
    if (!response.ok) {
      toast.error("The attachment could not be removed.");
      return;
    }
    toast.success("Attachment removed.");
    window.location.reload();
  };

  return (
    <div className="space-y-4" key={reloadKey}>
      {storageConfigured ? (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Field>
            <FieldLabel htmlFor="att-file">Attach a chart image (PNG, JPEG or WebP — max 5 MB)</FieldLabel>
            <input
              id="att-file"
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:text-foreground"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="att-kind" className="sr-only">Attachment kind</FieldLabel>
            <select id="att-kind" ref={kindInput} className="h-9 rounded-md border border-border bg-background px-2 text-sm" defaultValue="CHART" aria-label="Attachment kind">
              <option value="ENTRY">Entry</option>
              <option value="EXIT">Exit</option>
              <option value="CHART">Chart</option>
              <option value="NOTES">Notes</option>
            </select>
          </Field>
          <Button type="button" size="sm" onClick={() => void upload()} disabled={uploading}>
            {uploading ? "Uploading…" : "Attach"}
          </Button>
        </div>
      ) : (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          {storageConfiguredClientNote}
        </p>
      )}
      {screenshots.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {screenshots.map((screenshot) => (
            <li key={screenshot.id} className="overflow-hidden rounded-lg border border-border">
              {/* Ownership-checked private route — never a raw storage path. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/journal/attachments/${screenshot.id}`} alt={`${screenshot.kind} screenshot`} className="max-h-40 w-full bg-secondary object-contain" />
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
                <span>{screenshot.kind} · {(screenshot.sizeBytes / 1024).toFixed(0)} KB</span>
                <button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => void remove(screenshot.id)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No screenshots attached yet.</p>
      )}
    </div>
  );
}
