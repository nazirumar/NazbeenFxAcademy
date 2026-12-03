"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getOrCreatePreferences, updatePreferences, updateProfile } from "@/modules/users/service";
import type { FormState } from "@/types/actions";

/**
 * Profile & preferences server actions. The session user id scopes every
 * write; role, email and account status are NOT editable through these
 * actions (email change and deletion have dedicated, stricter flows).
 */

export async function updateProfileAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/profile");

  const result = await updateProfile(user.id, {
    displayName: formData.get("displayName"),
    bio: formData.get("bio") ?? "",
    timezone: formData.get("timezone"),
    preferredLanguage: formData.get("preferredLanguage"),
    country: formData.get("country") ?? "",
  });

  if (!result.ok) return { status: "error", message: result.error.message, fieldErrors: result.error.fields };

  revalidatePath("/dashboard/profile");
  revalidatePath("/dashboard");
  return { status: "success", message: "Profile saved." };
}

export async function updatePreferencesAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/settings");

  const result = await updatePreferences(user.id, {
    theme: formData.get("theme") ?? "system",
    timezone: formData.get("timezone"),
    preferredLanguage: formData.get("preferredLanguage"),
    dailyStudyGoalMinutes: Number(formData.get("dailyStudyGoalMinutes") ?? 30),
    notifyLearningReminders: formData.get("notifyLearningReminders") === "on",
    notifyAnnouncements: formData.get("notifyAnnouncements") === "on",
    notifyCourseUpdates: formData.get("notifyCourseUpdates") === "on",
    notifyEmail: formData.get("notifyEmail") === "on",
  });

  if (!result.ok) return { status: "error", message: result.error.message, fieldErrors: result.error.fields };

  revalidatePath("/dashboard/settings");
  return { status: "success", message: "Settings saved." };
}

/**
 * Section-specific preference updates: each action loads the persisted
 * record, merges the section's fields and saves — partial forms cannot
 * accidentally clear other sections' settings.
 */
export async function updateAppearanceAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/settings");
  const current = await getOrCreate(user.id);

  const result = await updatePreferences(user.id, {
    theme: formData.get("theme") ?? current.theme,
    timezone: current.timezone,
    preferredLanguage: current.preferredLanguage,
    dailyStudyGoalMinutes: current.dailyStudyGoalMinutes,
    notifyLearningReminders: current.notifyLearningReminders,
    notifyAnnouncements: current.notifyAnnouncements,
    notifyCourseUpdates: current.notifyCourseUpdates,
    notifyEmail: current.notifyEmail,
  });

  if (!result.ok) return { status: "error", message: result.error.message, fieldErrors: result.error.fields };
  revalidatePath("/dashboard/settings");
  return { status: "success", message: `Theme preference saved (${result.data.theme}).` };
}

export async function updateLearningPrefsAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/settings");
  const current = await getOrCreate(user.id);

  const result = await updatePreferences(user.id, {
    theme: current.theme,
    timezone: formData.get("timezone") ?? current.timezone,
    preferredLanguage: current.preferredLanguage,
    dailyStudyGoalMinutes: Number(formData.get("dailyStudyGoalMinutes") ?? current.dailyStudyGoalMinutes),
    notifyLearningReminders: current.notifyLearningReminders,
    notifyAnnouncements: current.notifyAnnouncements,
    notifyCourseUpdates: current.notifyCourseUpdates,
    notifyEmail: current.notifyEmail,
  });

  if (!result.ok) return { status: "error", message: result.error.message, fieldErrors: result.error.fields };
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  return { status: "success", message: "Learning settings saved." };
}

export async function updateNotificationPrefsAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/settings");
  const current = await getOrCreate(user.id);

  const result = await updatePreferences(user.id, {
    theme: current.theme,
    timezone: current.timezone,
    preferredLanguage: current.preferredLanguage,
    dailyStudyGoalMinutes: current.dailyStudyGoalMinutes,
    notifyLearningReminders: formData.get("notifyLearningReminders") === "on",
    notifyAnnouncements: formData.get("notifyAnnouncements") === "on",
    notifyCourseUpdates: formData.get("notifyCourseUpdates") === "on",
    notifyEmail: formData.get("notifyEmail") === "on",
  });

  if (!result.ok) return { status: "error", message: result.error.message, fieldErrors: result.error.fields };
  revalidatePath("/dashboard/settings");
  return { status: "success", message: "Notification preferences saved." };
}

async function getOrCreate(userId: string) {
  return getOrCreatePreferences(userId);
}
