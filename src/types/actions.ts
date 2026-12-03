export interface FormState {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string[]>;
  /**
   * Development-only fallback link (e.g. a password-reset URL) surfaced when
   * no email transport is configured. Only populated outside production —
   * the UI labels it as a development fallback wherever it appears.
   */
  devLink?: string;
}

export const idleFormState: FormState = { status: "idle" };
