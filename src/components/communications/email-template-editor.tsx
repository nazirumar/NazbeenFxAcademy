"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  saveEmailTemplateAction,
  sendTemplateTestAction,
  setEmailTemplateEnabledAction,
} from "@/modules/communications/actions";
import { renderTemplate, TEMPLATE_VARIABLES } from "@/modules/communications/templates";

export interface TemplateEditorValues {
  id?: string;
  key: string;
  name: string;
  category: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  description: string;
  enabled: boolean;
  status: "DRAFT" | "ACTIVE" | "INACTIVE" | "ARCHIVED";
  version: number;
  lastTestedAt: string | null;
}

const sampleValues = {
  name: "Student",
  email: "student@example.com",
  actionUrl: "https://example.com/dashboard",
  courseName: "Sample course",
  planName: "Sample plan",
  amount: "NGN 0",
  announcementTitle: "Sample announcement",
  announcementMessage: "This is a preview of your announcement.",
  unsubscribeUrl: "https://example.com/unsubscribe?token=sample",
};

export function EmailTemplateEditor({
  values,
  emailConfigured,
}: {
  values: TemplateEditorValues;
  emailConfigured: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState(values);
  const [testTo, setTestTo] = useState("");

  function set<K extends keyof TemplateEditorValues>(key: K, value: TemplateEditorValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function save() {
    startTransition(async () => {
      const result = await saveEmailTemplateAction({
        id: form.id,
        key: form.key,
        name: form.name,
        category: form.category,
        subject: form.subject,
        textBody: form.textBody,
        htmlBody: form.htmlBody || null,
        description: form.description || null,
        enabled: form.enabled,
        status: form.status,
      });
      if (!result.ok) toast.error(result.error.message);
      else {
        toast.success("Template saved.");
        router.refresh();
      }
    });
  }

  function toggleEnabled() {
    if (!form.id) return;
    startTransition(async () => {
      const result = await setEmailTemplateEnabledAction(form.id!, !form.enabled);
      if (!result.ok) toast.error(result.error.message);
      else {
        set("enabled", !form.enabled);
        toast.success(form.enabled ? "Template disabled." : "Template enabled.");
        router.refresh();
      }
    });
  }

  function testSend() {
    if (!form.id) return;
    startTransition(async () => {
      const result = await sendTemplateTestAction({ templateId: form.id!, to: testTo });
      if (!result.ok) toast.error(result.error.message);
      else {
        toast.success(
          result.data.delivered
            ? `Test email accepted by ${result.data.provider}.`
            : `Not delivered (${result.data.reason ?? "provider not configured"}).`,
        );
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-5 rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{form.id ? `Edit template: ${form.name}` : "New email template"}</h2>
          <p className="text-xs text-muted-foreground">Version {form.version} · Allowed variables: {Object.keys(TEMPLATE_VARIABLES).join(", ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {form.id ? (
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={toggleEnabled}>
              {form.enabled ? "Disable" : "Enable"}
            </Button>
          ) : null}
          <Button type="button" size="sm" disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save template"}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="tpl-name">Name</Label>
          <Input id="tpl-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tpl-key">Key</Label>
          <Input id="tpl-key" value={form.key} onChange={(e) => set("key", e.target.value)} placeholder="e.g. custom.welcome" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tpl-category">Category</Label>
          <Input id="tpl-category" value={form.category} onChange={(e) => set("category", e.target.value)} placeholder="transactional | announcement | marketing" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tpl-status">Status</Label>
          <select
            id="tpl-status"
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={form.status}
            onChange={(e) => set("status", e.target.value as TemplateEditorValues["status"])}
          >
            <option value="ACTIVE">ACTIVE</option>
            <option value="DRAFT">DRAFT</option>
            <option value="INACTIVE">INACTIVE</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="tpl-subject">Subject</Label>
        <Input id="tpl-subject" value={form.subject} onChange={(e) => set("subject", e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="tpl-text">Plain text body</Label>
        <Textarea id="tpl-text" rows={8} value={form.textBody} onChange={(e) => set("textBody", e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="tpl-html">Optional HTML source (rendered as escaped text, never executable)</Label>
        <Textarea id="tpl-html" rows={4} value={form.htmlBody} onChange={(e) => set("htmlBody", e.target.value)} />
      </div>

      <div className="rounded-lg border border-border bg-secondary/40 p-3">
        <p className="text-xs font-semibold">Preview</p>
        <p className="mt-1 text-sm font-medium">Subject: {renderTemplate(form.subject, sampleValues) || "(empty)"}</p>
        <pre className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{renderTemplate(form.textBody, sampleValues)}</pre>
      </div>

      {form.id ? (
        <div className="flex flex-wrap items-end gap-2 border-t border-border pt-4">
          <div className="space-y-1">
            <Label htmlFor="tpl-test-to">Send a real test to</Label>
            <Input id="tpl-test-to" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="admin@example.com" className="w-64" />
          </div>
          <Button type="button" variant="outline" size="sm" disabled={pending || !emailConfigured || !testTo.trim()} onClick={testSend}>
            Send test email
          </Button>
          {!emailConfigured ? (
            <span className="text-xs text-muted-foreground">Email transport is not configured — no test can be delivered.</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
