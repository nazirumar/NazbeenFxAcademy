import "server-only";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { recordActivity } from "@/lib/activity";
import { preferencesSchema, profileUpdateSchema } from "@/modules/auth/schemas";
import { fail, ok, type ApiResult } from "@/types/api";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

const log = logger.child("users");

export type UserPreferenceDTO = Prisma.UserPreferenceGetPayload<object>;

/**
 * Profile & preference services — the single server-side implementation used
 * by both the settings/profile server actions and the /api/me routes.
 * Every function scopes to the passed userId; callers must resolve that id
 * from the session, never from client input.
 */

/** Lazily creates the preference row so settings always have a baseline. */
export async function getOrCreatePreferences(userId: string): Promise<UserPreferenceDTO> {
  const existing = await db.userPreference.findUnique({ where: { userId } });
  if (existing) return existing;
  try {
    return await db.userPreference.create({ data: { userId } });
  } catch (error) {
    // Unique-race safe fallback.
    log.debug("preference create raced, re-reading", { error: String(error) });
    const created = await db.userPreference.findUnique({ where: { userId } });
    if (!created) throw error;
    return created;
  }
}

export async function updateProfile(
  userId: string,
  raw: unknown,
): Promise<ApiResult<{ displayName: string; bio: string | null; timezone: string; preferredLanguage: string; country: string | null }>> {
  const parsed = profileUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Please fix the highlighted fields.", zodFields(parsed.error));
  }

  const { displayName, bio, timezone, preferredLanguage, country } = parsed.data;

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
  if (!user) return fail("NOT_FOUND", "Account not found.");

  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { name: displayName } }),
    db.profile.upsert({
      where: { userId },
      update: {
        displayName,
        bio: bio || null,
        timezone,
        preferredLanguage,
        country: country || null,
      },
      create: {
        userId,
        displayName,
        bio: bio || null,
        timezone,
        preferredLanguage,
        country: country || null,
      },
    }),
  ]);

  await recordActivity({
    userId,
    activityType: "PROFILE_UPDATED",
    description: "Profile details updated",
  });

  return ok({ displayName, bio: bio || null, timezone, preferredLanguage, country: country || null });
}

export async function updatePreferences(
  userId: string,
  raw: unknown,
): Promise<ApiResult<UserPreferenceDTO>> {
  const parsed = preferencesSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Please fix the highlighted fields.", zodFields(parsed.error));
  }

  await getOrCreatePreferences(userId);
  const updated = await db.userPreference.update({
    where: { userId },
    data: {
      theme: parsed.data.theme,
      timezone: parsed.data.timezone,
      preferredLanguage: parsed.data.preferredLanguage,
      dailyStudyGoalMinutes: parsed.data.dailyStudyGoalMinutes,
      notifyLearningReminders: parsed.data.notifyLearningReminders,
      notifyAnnouncements: parsed.data.notifyAnnouncements,
      notifyCourseUpdates: parsed.data.notifyCourseUpdates,
      notifyCommunity: parsed.data.notifyCommunity ?? true,
      notifyEducationalEmails: parsed.data.notifyEducationalEmails ?? false,
      notifyPromotionalEmails: parsed.data.notifyPromotionalEmails ?? false,
      notifyEmail: parsed.data.notifyEmail,
    },
  });

  return ok(updated);
}

function zodFields(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
