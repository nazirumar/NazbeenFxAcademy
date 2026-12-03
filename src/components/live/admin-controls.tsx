"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { promoteWaitlistAction } from "@/modules/live/actions";
import { upsertProviderAction } from "@/modules/live/admin-actions";

/** Waitlist promotion (admin). */
export function PromoteWaitlistButton({ sessionId }: { sessionId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-7 px-2 text-xs"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await promoteWaitlistAction(sessionId);
          if (!result.ok) {
            toast.error(result.error.message);
            return;
          }
          toast.success(result.data.promoted ? "Earliest waitlisted student promoted (audited)." : "Nothing to promote.");
          router.refresh();
        });
      }}
    >
      Promote waitlist
    </Button>
  );
}

export interface ProviderRow {
  id: string;
  slug: string;
  name: string;
  kind: string;
  allowedDomains: string[];
  enabled: boolean;
  sessionCount: number;
}

/** Provider management form (admin). */
export function ProviderForm({ provider }: { provider: ProviderRow | null }) {
  const [pending, startTransition] = useTransition();
  const [slug, setSlug] = useState(provider?.slug ?? "");
  const [name, setName] = useState(provider?.name ?? "");
  const [kind, setKind] = useState(provider?.kind ?? "EXTERNAL_LINK");
  const [domains, setDomains] = useState(provider?.allowedDomains.join(", ") ?? "");
  const [enabled, setEnabled] = useState(provider?.enabled ?? true);
  const router = useRouter();

  const submit = () => {
    startTransition(async () => {
      const result = await upsertProviderAction({
        ...(provider?.id ? { id: provider.id } : {}),
        slug,
        name,
        kind: kind as "EXTERNAL_LINK",
        allowedDomains: domains.split(",").map((item) => item.trim()).filter(Boolean),
        enabled,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(provider?.id ? "Provider updated." : "Provider created.");
      router.refresh();
    });
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor={`provider-slug-${provider?.id ?? "new"}`}>Slug</Label>
        <Input id={`provider-slug-${provider?.id ?? "new"}`} value={slug} onChange={(event) => setSlug(event.target.value)} className="font-mono" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`provider-name-${provider?.id ?? "new"}`}>Name</Label>
        <Input id={`provider-name-${provider?.id ?? "new"}`} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`provider-kind-${provider?.id ?? "new"}`}>Kind</Label>
        <select id={`provider-kind-${provider?.id ?? "new"}`} value={kind} onChange={(event) => setKind(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
          {["EXTERNAL_LINK", "API", "EMBEDDED"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ").toLowerCase()}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`provider-domains-${provider?.id ?? "new"}`}>Allowed domains (comma-separated)</Label>
        <Input id={`provider-domains-${provider?.id ?? "new"}`} value={domains} onChange={(event) => setDomains(event.target.value)} placeholder="zoom.us, meet.google.com" className="font-mono text-xs" />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="size-4" /> Enabled
        </label>
        <Button type="button" size="sm" disabled={pending} onClick={submit}>{pending ? "Saving…" : provider?.id ? "Save" : "Create"}</Button>
      </div>
    </div>
  );
}
