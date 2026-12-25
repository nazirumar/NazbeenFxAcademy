"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  updateAppearanceAction,
  updateLearningPrefsAction,
  updateNotificationPrefsAction,
} from "@/modules/users/actions";
import { idleFormState } from "@/types/actions";

export interface PreferencesValues {
  theme: string;
  timezone: string;
  preferredLanguage: string;
  dailyStudyGoalMinutes: number;
  notifyLearningReminders: boolean;
  notifyAnnouncements: boolean;
  notifyCourseUpdates: boolean;
  notifyCommunity: boolean;
  notifyEducationalEmails: boolean;
  notifyPromotionalEmails: boolean;
  notifyEmail: boolean;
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

const THEMES = [
  { value: "system", label: "System — follow your device" },
  { value: "dark", label: "Dark (default)" },
  { value: "light", label: "Light" },
] as const;

const ACTIONS = {
  appearance: updateAppearanceAction,
  learning: updateLearningPrefsAction,
  notifications: updateNotificationPrefsAction,
} as const;

/**
 * Persisted workspace preferences (appearance, learning, notifications).
 * Each section is its own form with a dedicated server action that merges
 * server-side, so partial forms never clear other sections' settings.
 */
export function PreferencesForm({
  section,
  values,
}: {
  section: "appearance" | "learning" | "notifications";
  values: PreferencesValues;
}) {
  const [state, formAction, pending] = useActionState(ACTIONS[section], idleFormState);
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

      {section === "appearance" ? (
        <Field data-invalid={error("theme") ? "" : undefined}>
          <FieldLabel htmlFor={`pref-theme-${section}`}>Theme preference</FieldLabel>
          <select
            id={`pref-theme-${section}`}
            name="theme"
            defaultValue={values.theme}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm sm:max-w-72"
          >
            {THEMES.map((theme) => (
              <option key={theme.value} value={theme.value}>
                {theme.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Saved to your account. The header toggle applies the change instantly on this device.
          </p>
          <FieldError>{error("theme")}</FieldError>
        </Field>
      ) : null}

      {section === "learning" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={error("timezone") ? "" : undefined}>
            <FieldLabel htmlFor={`pref-timezone-${section}`}>Timezone</FieldLabel>
            <select
              id={`pref-timezone-${section}`}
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
          <Field data-invalid={error("dailyStudyGoalMinutes") ? "" : undefined}>
            <FieldLabel htmlFor={`pref-goal-${section}`}>Daily learning target (minutes)</FieldLabel>
            <input
              id={`pref-goal-${section}`}
              name="dailyStudyGoalMinutes"
              type="number"
              min={5}
              max={480}
              step={5}
              defaultValue={values.dailyStudyGoalMinutes}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
              aria-invalid={Boolean(error("dailyStudyGoalMinutes"))}
            />
            <FieldError>{error("dailyStudyGoalMinutes")}</FieldError>
          </Field>
        </div>
      ) : null}

      {section === "notifications" ? (
        <fieldset className="space-y-3">
          <legend className="sr-only">Notification preferences</legend>
          {(
            [
              ["notifyLearningReminders", "Learning reminders", "Nudges toward your daily target — education only, never trading calls."],
              ["notifyAnnouncements", "Platform announcements", "Curriculum and feature updates."],
              ["notifyCourseUpdates", "Course notifications", "Enrollment and lesson updates."],
              ["notifyCommunity", "Community notifications", "Replies, mentions and community activity."],
              ["notifyEmail", "Email delivery", "Also send important notifications by email. Security alerts are always created in-app."],
              ["notifyEducationalEmails", "Educational email updates", "Optional learning digests and course news. Off by default; you can unsubscribe any time."],
              ["notifyPromotionalEmails", "Promotional & announcement emails", "Optional announcements, offers and marketing updates. Off by default; you can unsubscribe any time."],
            ] as const
          ).map(([name, label, hint]) => (
            <label key={name} htmlFor={`pref-${name}`} className="flex items-start gap-2.5 text-sm">
              <input
                id={`pref-${name}`}
                name={name}
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
                defaultChecked={values[name]}
              />
              <span>
                <span className="font-medium text-foreground">{label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
