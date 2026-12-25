/**
 * Shared Zod schemas (auth, profile, preferences, goals, study sessions).
 *
 * Pure module — imported by client forms and server actions alike. The server
 * ALWAYS re-validates; client-side validation is instant feedback only.
 *
 * Email is normalized to lowercase at parse time so lookups and storage stay
 * consistent. Password rules: 10–72 chars (72 is bcrypt's limit), must
 * contain a letter and a digit.
 */
import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required")
  .max(255, "Email is too long")
  .email("Enter a valid email address")
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(72, "Password must be at most 72 characters")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(80, "Name must be at most 80 characters");

export const confirmPasswordSchema = z.string().min(1, "Confirm your password");

export const registerSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: confirmPasswordSchema,
    acceptTerms: z.boolean().refine((value) => value, "You must accept the Terms of Service"),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(72),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(10, "Invalid or missing reset token").max(200),
    password: passwordSchema,
    confirmPassword: confirmPasswordSchema,
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required").max(72),
    newPassword: passwordSchema,
    confirmPassword: confirmPasswordSchema,
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  })
  .refine((values) => values.currentPassword !== values.newPassword, {
    path: ["newPassword"],
    message: "Choose a password you have not used here",
  });

export const changeEmailSchema = z.object({
  newEmail: emailSchema,
  currentPassword: z.string().min(1, "Current password is required").max(72),
});

export const verifyEmailTokenSchema = z.object({
  token: z.string().min(10, "Invalid or missing verification token").max(200),
});

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters")
  .max(80, "Display name must be at most 80 characters");

export const bioSchema = z.string().trim().max(500, "Bio must be at most 500 characters");

/** IANA timezones available in this runtime (fallback: "Area/City" shape). */
const SUPPORTED_TIMEZONES: ReadonlySet<string> = (() => {
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
      .supportedValuesOf?.("timeZone");
    return supported ? new Set(supported) : new Set<string>();
  } catch {
    return new Set<string>();
  }
})();

export const timezoneSchema = z
  .string()
  .trim()
  .max(64)
  .refine(
    (value) =>
      value === "UTC" ||
      (SUPPORTED_TIMEZONES.size > 0
        ? SUPPORTED_TIMEZONES.has(value)
        : /^[A-Za-z_]+\/[A-Za-z_+-]+$/.test(value)),
    { message: "Choose a valid timezone (e.g. Europe/Berlin or UTC)" },
  );

export const languageSchema = z.enum(["en"], {
  message: "Supported language is English (more languages come later)",
});

export const countrySchema = z
  .string()
  .trim()
  .max(60, "Country must be at most 60 characters")
  .optional()
  .or(z.literal(""));

export const profileUpdateSchema = z.object({
  displayName: displayNameSchema,
  bio: bioSchema.optional().or(z.literal("")),
  timezone: timezoneSchema,
  preferredLanguage: languageSchema,
  country: countrySchema,
});

export type ProfileUpdateInput = z.output<typeof profileUpdateSchema>;
export type ProfileUpdateFormValues = z.input<typeof profileUpdateSchema>;

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export const themePreferenceSchema = z.enum(["system", "dark", "light"]);

export const dailyStudyGoalSchema = z
  .number()
  .int()
  .min(5, "Daily goal must be at least 5 minutes")
  .max(480, "Daily goal must be at most 8 hours");

export const preferencesSchema = z.object({
  theme: themePreferenceSchema,
  timezone: timezoneSchema,
  preferredLanguage: languageSchema,
  dailyStudyGoalMinutes: dailyStudyGoalSchema,
  notifyLearningReminders: z.boolean(),
  notifyAnnouncements: z.boolean(),
  notifyCourseUpdates: z.boolean(),
  notifyCommunity: z.boolean().optional().default(true),
  notifyEducationalEmails: z.boolean().optional().default(false),
  notifyPromotionalEmails: z.boolean().optional().default(false),
  notifyEmail: z.boolean(),
});

export type PreferencesInput = z.output<typeof preferencesSchema>;

// ---------------------------------------------------------------------------
// Learning goals (education-focused: consistency, process, risk awareness)
// ---------------------------------------------------------------------------

export const goalTitleSchema = z
  .string()
  .trim()
  .min(3, "Goal title must be at least 3 characters")
  .max(120, "Goal title must be at most 120 characters");

export const goalDescriptionSchema = z
  .string()
  .trim()
  .max(500, "Description must be at most 500 characters");

export const goalCreateSchema = z.object({
  title: goalTitleSchema,
  description: goalDescriptionSchema.optional().or(z.literal("")),
  targetMinutesPerDay: dailyStudyGoalSchema.optional(),
  targetDate: z.coerce.date().optional().nullable(),
});

export const goalUpdateSchema = z.object({
  title: goalTitleSchema.optional(),
  description: goalDescriptionSchema.optional().or(z.literal("")),
  targetMinutesPerDay: dailyStudyGoalSchema.optional().nullable(),
  targetDate: z.coerce.date().optional().nullable(),
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]).optional(),
});

export const goalIdSchema = z.string().min(1).max(64);

export type GoalCreateInput = z.output<typeof goalCreateSchema>;
export type GoalUpdateInput = z.output<typeof goalUpdateSchema>;
export type GoalCreateFormValues = z.input<typeof goalCreateSchema>;

// ---------------------------------------------------------------------------
// Study sessions (server clamps/caps values — see modules/study/service.ts)
// ---------------------------------------------------------------------------

export const studySessionSchema = z.object({
  /** Visible-tab seconds accumulated client-side; server clamps to 30–3600. */
  durationSeconds: z.number().int().min(1).max(3600),
  /** When the tracked period started (ISO). Must be in the past. */
  startedAt: z.coerce.date(),
  relatedCourseId: z.string().max(64).optional(),
});

export type StudySessionInput = z.output<typeof studySessionSchema>;

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const markNotificationSchema = z.object({ read: z.boolean() });

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(20),
});

// ---------------------------------------------------------------------------
// Account deletion
// ---------------------------------------------------------------------------

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Enter your password to confirm").max(72),
  confirmText: z
    .string()
    .refine((value) => value === "DELETE", 'Type "DELETE" to confirm account removal'),
});

export type DeleteAccountInput = z.output<typeof deleteAccountSchema>;

export type RegisterInput = z.output<typeof registerSchema>;
export type LoginInput = z.output<typeof loginSchema>;

export type RegisterFormValues = z.input<typeof registerSchema>;
export type LoginFormValues = z.input<typeof loginSchema>;
