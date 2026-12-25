"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  archiveAnnouncementAction,
  estimateCommunicationAudienceAction,
  publishAnnouncementAction,
  saveAnnouncementAction,
} from "@/modules/communications/actions";

const AUDIENCES = [
  { value: "ALL", label: "All active accounts" },
  { value: "STUDENTS", label: "Students & members" },
  { value: "INSTRUCTORS", label: "Instructors & mentors" },
  { value: "ACTIVE_SUBSCRIBERS", label: "Active subscribers" },
  { value: "COURSE_ENROLLEES", label: "Course enrollees" },
  { value: "PLAN_MEMBERS", label: "Plan members" },
] as const;

export interface AnnouncementValues {
  id?: string;
  title: string;
  message: string;
  audience: (typeof AUDIENCES)[number]["value"];
  audienceRef: string;
  publishInApp: boolean;
  sendEmail: boolean;
  scheduledAt: string;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
}

export function AnnouncementEditor({
  values,
  emailConfigured,
}: {
  values: AnnouncementValues;
  emailConfigured: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState(values);
  const [estimate, setEstimate] = useState<{ count: number; capped: boolean } | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  function set<K extends keyof AnnouncementValues>(key: K, value: AnnouncementValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setEstimate(null);
  }

  function estimateAudience() {
    startTransition(async () => {
      const result = await estimateCommunicationAudienceAction(
        form.audience,
        form.audienceRef || null,
      );
      if (!result.ok) toast.error(result.error.message);
      else setEstimate({ count: result.data.count, capped: result.data.capped });
    });
  }

  function save() {
    let scheduledAt: string | null = null;
    if (form.scheduledAt.trim()) {
      const parsed = new Date(form.scheduledAt.trim());
      if (Number.isNaN(parsed.getTime())) {
        toast.error("Enter a valid ISO 8601 date/time (e.g. 2026-12-24T10:00:00Z).");
        return;
      }
      scheduledAt = parsed.toISOString();
    }
    startTransition(async () => {
      const result = await saveAnnouncementAction({
        id: form.id,
        title: form.title,
        message: form.message,
        audience: form.audience,
        audienceRef: form.audienceRef || null,
        publishInApp: form.publishInApp,
        sendEmail: form.sendEmail,
        scheduledAt,
      });
      if (!result.ok) toast.error(result.error.message);
      else {
        toast.success(result.data.status === "SCHEDULED" ? "Announcement scheduled." : "Draft saved.");
        router.push(`/admin/communications/announcements?id=${result.data.id}`);
        router.refresh();
      }
    });
  }

  function publish() {
    if (!form.id) return;
    startTransition(async () => {
      const result = await publishAnnouncementAction(form.id!, confirmed);
      if (!result.ok) toast.error(result.error.message);
      else {
        toast.success(`Published: ${result.data.sent} sent, ${result.data.skipped} skipped, ${result.data.failed} failed.`);
        router.refresh();
      }
    });
  }

  function archive() {
    if (!form.id) return;
    startTransition(async () => {
      const result = await archiveAnnouncementAction(form.id!);
      if (!result.ok) toast.error(result.error.message);
      else {
        toast.success("Announcement archived.");
        router.refresh();
      }
    });
  }

  const editable = form.status === "DRAFT" || form.status === "SCHEDULED";

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          {form.id ? `Announcement (${form.status.toLowerCase()})` : "New announcement"}
        </h2>
        <div className="flex flex-wrap gap-2">
          {editable ? (
            <>
              <Button type="button" size="sm" disabled={pending} onClick={save}>
                {form.scheduledAt ? "Schedule" : "Save draft"}
              </Button>
              {form.id ? (
                <Button type="button" size="sm" variant="outline" disabled={pending || !confirmed} onClick={publish}>
                  Publish now
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={archive}>
                Archive
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="ann-title">Title</Label>
        <Input id="ann-title" value={form.title} onChange={(e) => set("title", e.target.value)} disabled={!editable} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ann-message">Message</Label>
        <Textarea id="ann-message" rows={5} value={form.message} onChange={(e) => set("message", e.target.value)} disabled={!editable} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="ann-audience">Audience</Label>
          <select
            id="ann-audience"
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={form.audience}
            onChange={(e) => set("audience", e.target.value as AnnouncementValues["audience"])}
            disabled={!editable}
          >
            {AUDIENCES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ann-ref">Audience reference (course/plan id, optional)</Label>
          <Input id="ann-ref" value={form.audienceRef} onChange={(e) => set("audienceRef", e.target.value)} disabled={!editable} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ann-schedule">Schedule for (optional, ISO 8601 UTC)</Label>
          <Input id="ann-schedule" type="text" placeholder="2026-12-24T10:00:00Z" value={form.scheduledAt} onChange={(e) => set("scheduledAt", e.target.value)} disabled={!editable} />
        </div>
      </div>

      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.publishInApp} onChange={(e) => set("publishInApp", e.target.checked)} disabled={!editable} />
          In-app notification
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.sendEmail} onChange={(e) => set("sendEmail", e.target.checked)} disabled={!editable || !emailConfigured} />
          Optional email (consent-gated)
        </label>
      </div>
      {!emailConfigured ? (
        <p className="text-xs text-muted-foreground">Email transport is not configured; optional email delivery is unavailable.</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={estimateAudience}>
          Estimate audience
        </Button>
        {estimate ? (
          <span className="text-xs text-muted-foreground">
            {estimate.count} matching accounts{estimate.capped ? " (exceeds 5,000 send cap)" : ""}
          </span>
        ) : null}
      </div>

      {editable && form.id ? (
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          I confirm this announcement should be delivered to the estimated audience. Publishing is rate-limited to once per 10 minutes and cannot be undone.
        </label>
      ) : null}
    </div>
  );
}
