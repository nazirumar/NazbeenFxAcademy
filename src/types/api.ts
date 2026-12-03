/**
 * Uniform result envelope shared by services, API routes and form actions.
 * Services never throw for expected failures — they return typed results.
 */

export interface ApiErrorShape {
  code:
    | "BAD_REQUEST"
    | "UNAUTHORIZED"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "CONFLICT"
    | "VALIDATION"
    | "RATE_LIMITED"
    | "PAYMENT_REQUIRED"
    | "PROVIDER_ERROR"
    | "INTERNAL";
  message: string;
  fields?: Record<string, string[]>;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiErrorShape };

export function ok<T>(data: T): ApiResult<T> {
  return { ok: true, data };
}

export function fail(
  code: ApiErrorShape["code"],
  message: string,
  fields?: Record<string, string[]>,
): ApiResult<never> {
  return { ok: false, error: { code, message, fields } };
}

/** HTTP status for an error code. */
export function statusForError(code: ApiErrorShape["code"]): number {
  switch (code) {
    case "BAD_REQUEST":
      return 400;
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "CONFLICT":
      return 409;
    case "VALIDATION":
      return 400;
    case "RATE_LIMITED":
      return 429;
    case "PAYMENT_REQUIRED":
      return 402;
    case "PROVIDER_ERROR":
      return 502;
    case "INTERNAL":
      return 500;
  }
}
