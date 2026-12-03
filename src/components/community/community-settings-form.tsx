"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateCommunitySettingsAction } from "@/modules/community/admin-actions";

/** Admin community settings: posting toggle + guidelines content. */
export function CommunitySettingsForm({
  postingEnabled,
  guidelinesMd,
}: {
  postingEnabled: boolean;
  guidelinesMd: string;
}) {
  const [pending, startTransition] = useTransition();
  const [enabled, setEnabled] = useState(postingEnabled);
  const [guidelines, setGuidelines] = useState(guidelinesMd);

  const save = () => {
    startTransition(async () => {
      const result = await updateCommunitySettingsAction({
        postingEnabled: enabled,
        guidelinesMd: guidelines.trim().length > 0 ? guidelines : null,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Community settings saved.");
    });
  };

  return (
    <div className="space-y-4">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => setEnabled(event.target.checked)}
          className="mt-0.5 size-4"
        />
        <span>
          Community posting enabled
          <span className="block text-xs text-muted-foreground">
            When off, members can still read, search, bookmark and follow — but new discussions and replies are closed with an honest notice.
          </span>
        </span>
      </label>

      <div className="space-y-1.5">
        <Label htmlFor="guidelines-md">Additional guidelines (Markdown, shown on /community/guidelines)</Label>
        <Textarea
          id="guidelines-md"
          value={guidelines}
          onChange={(event) => setGuidelines(event.target.value)}
          rows={8}
          placeholder="Space-specific rules, escalation paths, contact expectations… (optional)"
        />
      </div>

      <Button type="button" disabled={pending} onClick={save}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </div>
  );
}
