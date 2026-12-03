"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { updateProfileAction } from "@/modules/users/actions";
import { idleFormState } from "@/types/actions";

export interface ProfileFormValues {
  displayName: string;
  bio: string;
  timezone: string;
  country: string;
  preferredLanguage: string;
}

const TIMEZONES = [
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Istanbul",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
];

/** Editable profile fields — role/status/email are never editable here. */
export function ProfileEditForm({ values }: { values: ProfileFormValues }) {
  const [state, formAction, pending] = useActionState(updateProfileAction, idleFormState);

  const error = (field: string): string | undefined => state.fieldErrors?.[field]?.[0];

  return (
    <form action={formAction} noValidate className="space-y-4">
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

      <Field data-invalid={error("displayName") ? "" : undefined}>
        <FieldLabel htmlFor="profile-display-name">Display name</FieldLabel>
        <Input
          id="profile-display-name"
          name="displayName"
          type="text"
          defaultValue={values.displayName}
          aria-invalid={Boolean(error("displayName"))}
          required
        />
        <FieldError>{error("displayName")}</FieldError>
      </Field>

      <Field data-invalid={error("bio") ? "" : undefined}>
        <FieldLabel htmlFor="profile-bio">Bio (optional)</FieldLabel>
        <Textarea
          id="profile-bio"
          name="bio"
          rows={3}
          defaultValue={values.bio}
          placeholder="A sentence about your learning focus."
          aria-invalid={Boolean(error("bio"))}
        />
        <FieldError>{error("bio")}</FieldError>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={error("timezone") ? "" : undefined}>
          <FieldLabel htmlFor="profile-timezone">Timezone</FieldLabel>
          <select
            id="profile-timezone"
            name="timezone"
            defaultValue={values.timezone}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
          >
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
          <FieldError>{error("timezone")}</FieldError>
        </Field>
        <Field data-invalid={error("country") ? "" : undefined}>
          <FieldLabel htmlFor="profile-country">Country (optional)</FieldLabel>
          <Input
            id="profile-country"
            name="country"
            type="text"
            defaultValue={values.country}
            placeholder="Germany"
            aria-invalid={Boolean(error("country"))}
          />
          <FieldError>{error("country")}</FieldError>
        </Field>
      </div>

      <Field data-invalid={error("preferredLanguage") ? "" : undefined}>
        <FieldLabel htmlFor="profile-language">Preferred language</FieldLabel>
        <select
          id="profile-language"
          name="preferredLanguage"
          defaultValue={values.preferredLanguage}
          className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm sm:max-w-48"
        >
          <option value="en">English</option>
        </select>
        <p className="text-xs text-muted-foreground">More languages are planned; content is currently English-only.</p>
        <FieldError>{error("preferredLanguage")}</FieldError>
      </Field>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}
