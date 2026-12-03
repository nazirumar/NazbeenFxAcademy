/**
 * Contact form validation (pure Zod — shared by client form and server
 * action). `company` is the honeypot: humans never see it, bots fill it.
 */
import { z } from "zod";

export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be at most 80 characters"),
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .max(255)
    .email("Enter a valid email address")
    .transform((value) => value.toLowerCase()),
  subject: z
    .string()
    .trim()
    .min(3, "Subject must be at least 3 characters")
    .max(120, "Subject must be at most 120 characters"),
  message: z
    .string()
    .trim()
    .min(20, "Message must be at least 20 characters")
    .max(5000, "Message must be at most 5000 characters"),
  /** Honeypot field — humans never fill it. NOT rejected by the schema: a
   * filled honeypot passes validation so the server action can drop it
   * silently with a success-shaped response (bots learn nothing). */
  company: z.string().optional().default(""),
});

export type ContactInput = z.output<typeof contactSchema>;
export type ContactFormValues = z.input<typeof contactSchema>;

export const CONTACT_SUBJECT_OPTIONS = [
  "General question",
  "Courses & curriculum",
  "Memberships & pricing",
  "Technical issue",
  "Account support",
  "Feedback",
] as const;
