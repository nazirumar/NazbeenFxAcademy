import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/authorization";
import { statusForError, type ApiErrorShape, type ApiResult } from "@/types/api";
import type { SessionUser } from "@/types/auth";
import { z } from "zod";

/**
 * API route helpers: uniform JSON envelope, session resolution and Zod body
 * parsing. Every /api/me route resolves the user id from the SESSION —
 * client-supplied user ids are never trusted.
 */

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export function jsonError(error: ApiErrorShape): NextResponse {
  return NextResponse.json({ ok: false, error }, { status: statusForError(error.code) });
}

export function jsonResult<T>(result: ApiResult<T>, successStatus = 200): NextResponse {
  if (result.ok) return jsonOk(result.data, successStatus);
  return jsonError(result.error);
}

/**
 * Services use a lighter result shape (`{ ok:false, code, message }`) instead of
 * the full `ApiErrorShape`. This adapts it to the uniform envelope without
 * forcing every service to build an `error` object.
 */
export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: ApiErrorShape["code"]; message: string; fields?: Record<string, string[]> };

export function jsonServiceResult<T>(result: ServiceResult<T>, successStatus = 200): NextResponse {
  if (result.ok) return jsonOk(result.data, successStatus);
  return jsonError({ code: result.code, message: result.message, fields: result.fields });
}

export type ApiUser = SessionUser;

/** Returns the session user or a ready-to-send 401 response. */
export async function requireApiUser(): Promise<
  { user: ApiUser; response: null } | { user: null; response: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      response: jsonError({ code: "UNAUTHORIZED", message: "Sign in to access this resource." }),
    };
  }
  return { user, response: null };
}

export async function parseJsonBody(request: Request): Promise<
  { body: unknown; response: null } | { body: null; response: NextResponse }
> {
  try {
    const body = await request.json();
    return { body, response: null };
  } catch {
    return {
      body: null,
      response: jsonError({ code: "BAD_REQUEST", message: "Request body must be valid JSON." }),
    };
  }
}

export function zodFields(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
