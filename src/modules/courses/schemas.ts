/**
 * Zod schemas for the course engine (admin/instructor authoring + student
 * actions). Pure module — client forms and server actions/APIs share them.
 */
import { z } from "zod";
import { isManagedAttachmentUrl, isSafeExternalUrl } from "@/modules/courses/media-validation";

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => isSafeExternalUrl(value) !== null, "Use a public HTTPS URL");

export const slugSchema = z
  .string()
  .trim()
  .min(2, "Slug must be at least 2 characters")
  .max(80, "Slug must be at most 80 characters")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens");

export const courseStatusSchema = z.enum(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"]);
export const courseAccessSchema = z.enum(["FREE", "PREMIUM"]);
export const difficultySchema = z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
export const lessonTypeSchema = z.enum(["VIDEO", "ARTICLE", "PDF", "AUDIO", "QUIZ", "EMBED", "LIVE"]);
export const lessonStatusSchema = z.enum(["DRAFT", "PUBLISHED"]);

export const courseCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(120),
  slug: slugSchema,
  shortDescription: z.string().trim().min(20, "Write at least 20 characters").max(300),
  fullDescription: z.string().trim().min(50, "Write at least 50 characters").max(8000),
  categoryId: z.string().min(1, "Choose a category"),
  difficulty: difficultySchema,
  access: courseAccessSchema,
  estimatedDurationHours: z.coerce.number().int().min(0).max(500).default(0),
});

export const courseUpdateSchema = courseCreateSchema.extend({
  thumbnailUrl: safeHttpUrlSchema.optional().or(z.literal("")),
  coverImageUrl: safeHttpUrlSchema.optional().or(z.literal("")),
  objectives: z.string().trim().max(4000).optional().or(z.literal("")),
  prerequisites: z.string().trim().max(4000).optional().or(z.literal("")),
  seoTitle: z.string().trim().max(120).optional().or(z.literal("")),
  seoDescription: z.string().trim().max(300).optional().or(z.literal("")),
});

export const moduleSchema = z.object({
  title: z.string().trim().min(3, "Module title must be at least 3 characters").max(120),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const lessonSchema = z.object({
  title: z.string().trim().min(3, "Lesson title must be at least 3 characters").max(120),
  type: lessonTypeSchema,
  status: lessonStatusSchema,
  isRequired: z.boolean().default(true),
  isPreview: z.boolean().default(false),
  durationMinutes: z.coerce.number().int().min(0).max(600).default(0),
  contentHtml: z.string().max(100_000).optional().or(z.literal("")),
  videoUrl: safeHttpUrlSchema.optional().or(z.literal("")),
  audioUrl: safeHttpUrlSchema.optional().or(z.literal("")),
  embedUrl: safeHttpUrlSchema.optional().or(z.literal("")),
  sourceUrl: safeHttpUrlSchema.optional().or(z.literal("")),
});

export const attachmentSchema = z.object({
  title: z.string().trim().min(1).max(120),
  url: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) => isManagedAttachmentUrl(value) || isSafeExternalUrl(value) !== null,
      "Use a public HTTPS URL or a managed private upload",
    ),
});

export const prerequisiteSchema = z.object({
  prerequisiteLessonId: z.string().min(1),
});

export const quizSchema = z.object({
  title: z.string().trim().min(3, "Quiz title must be at least 3 characters").max(120),
  instructions: z.string().trim().max(2000).optional().or(z.literal("")),
  passingScore: z.coerce.number().int().min(1).max(100).default(70),
  timeLimitMinutes: z.coerce.number().int().min(1).max(240).optional(),
  attemptLimit: z.coerce.number().int().min(1).max(50).optional(),
  randomizeQuestions: z.boolean().default(false),
  randomizeOptions: z.boolean().default(false),
  showCorrectAnswers: z.boolean().default(false),
  published: z.boolean().default(false),
});

export const questionSchema = z
  .object({
    type: z.enum(["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "NUMERICAL"]),
    prompt: z.string().trim().min(5, "Write a question prompt of at least 5 characters").max(1000),
    points: z.coerce.number().int().min(1).max(100).default(1),
    explanation: z.string().trim().max(2000).optional().or(z.literal("")),
    // Options: 2–8 for choice questions; exactly 2 for TRUE_FALSE.
    options: z
      .array(z.object({ text: z.string().trim().min(1).max(300), isCorrect: z.boolean() }))
      .max(8)
      .optional(),
    numericAnswer: z.coerce.number().finite().optional(),
    numericTolerance: z.coerce.number().finite().min(0).optional(),
    gradingNotes: z.string().trim().max(2000).optional().or(z.literal("")),
  })
  .superRefine((value, ctx) => {
    const options = value.options ?? [];
    const correct = options.filter((o) => o.isCorrect).length;
    if (value.type === "TRUE_FALSE") {
      if (options.length !== 2 || correct !== 1) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "True/false questions need exactly two options and one correct answer." });
      }
    } else if (value.type === "SINGLE_CHOICE") {
      if (options.length < 2 || correct !== 1) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "Single-choice questions need at least two options and exactly one correct answer." });
      }
    } else if (value.type === "MULTIPLE_CHOICE") {
      if (options.length < 2 || correct < 1 || correct === options.length) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "Multiple-choice questions need at least one correct and one incorrect option." });
      }
    } else if (options.length > 0) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "This question type does not accept options." });
    }
    if (value.type === "NUMERICAL" && value.numericAnswer === undefined) {
      ctx.addIssue({ code: "custom", path: ["numericAnswer"], message: "Numerical questions need an expected answer." });
    }
  });

export const enrollSchema = z.object({ slug: slugSchema });

export const completeLessonSchema = z.object({ lessonId: z.string().min(1).max(64) });

export const playbackSchema = z.object({
  lessonId: z.string().min(1).max(64),
  seconds: z.coerce.number().min(0).max(43200),
});

export const submitQuizSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(64),
        selectedOptionIds: z.array(z.string().min(1).max(64)).max(8).optional(),
        textAnswer: z.string().max(4000).optional(),
        numericAnswer: z.coerce.number().optional(),
      }),
    )
    .max(200),
});

export const gradeAnswerSchema = z.object({
  answerId: z.string().min(1).max(64),
  isCorrect: z.boolean(),
  pointsAwarded: z.coerce.number().min(0).max(100),
});

export type CourseCreateInput = z.output<typeof courseCreateSchema>;
export type CourseUpdateInput = z.output<typeof courseUpdateSchema>;
export type LessonInput = z.output<typeof lessonSchema>;
export type QuizInput = z.output<typeof quizSchema>;
export type QuestionInput = z.output<typeof questionSchema>;
