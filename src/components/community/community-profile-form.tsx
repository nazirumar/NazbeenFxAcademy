"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveCommunityProfileAction } from "@/modules/community/actions";
import { idleFormState } from "@/types/actions";

export interface CommunityProfileValues {
  username: string;
  interests: string;
  experienceLevel: string;
  communityVisible: boolean;
  activityVisible: boolean;
}

/** Community identity + privacy controls (Phase 10). */
export function CommunityProfileForm({ values }: { values: CommunityProfileValues }) {
  const [state, formAction, pending] = useActionState(saveCommunityProfileAction, idleFormState);

  return (
    <form action={formAction} noValidate className="space-y-4">
      {state.status === "success" && state.message ? (
        <p role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          {state.message}{" "}
          {values.username || state.message.includes("saved") ? (
            <Link href="/community" className="underline">Open the community</Link>
          ) : null}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <Field>
        <FieldLabel htmlFor="community-username">Community username (@handle)</FieldLabel>
        <Input
          id="community-username"
          name="username"
          type="text"
          defaultValue={values.username}
          placeholder="e.g. process-first-pip"
          className="max-w-xs font-mono"
        />
        <p className="text-xs text-muted-foreground">3-20 lowercase letters, numbers, dashes. This is how members mention you: @username. Emails and real names are never shown in the community.</p>
      </Field>

      <Field>
        <FieldLabel htmlFor="community-interests">Learning interests (optional)</FieldLabel>
        <Input id="community-interests" name="interests" type="text" defaultValue={values.interests} placeholder="e.g. market structure, risk management" />
      </Field>

      <Field>
        <FieldLabel htmlFor="community-experience">Self-selected experience level (optional)</FieldLabel>
        <select
          id="community-experience"
          name="experienceLevel"
          defaultValue={values.experienceLevel || "NOT_SHARED"}
          className="w-full max-w-xs rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="NOT_SHARED">Not shared</option>
          <option value="BEGINNER">Beginner</option>
          <option value="INTERMEDIATE">Intermediate</option>
          <option value="ADVANCED">Advanced</option>
        </select>
        <p className="text-xs text-muted-foreground">Self-described only — experience level never implies trading skill or profitability.</p>
      </Field>

      <div className="space-y-2 rounded-lg border border-border p-3">
        <p className="text-sm font-medium">Privacy</p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="communityVisible" defaultChecked={values.communityVisible} className="mt-0.5 size-4" />
          <span>
            Show my community profile to other members
            <span className="block text-xs text-muted-foreground">When off, your profile page is private — other members cannot open it.</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="activityVisible" defaultChecked={values.activityVisible} className="mt-0.5 size-4" />
          <span>
            Show my community activity on my profile
            <span className="block text-xs text-muted-foreground">When off, other members see an honest “activity private” note instead of your posts.</span>
          </span>
        </label>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save community profile"}
      </Button>
    </form>
  );
}
