import "server-only";
import { headers } from "next/headers";
import { z } from "zod";

/**
 * Shared server helpers for auth server actions. Kept out of the
 * "use server" modules, which may only export async functions.
 */

/** Best-effort client identifier for rate limiting (proxy/CDN IP). */
export async function clientKey(action: string): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";
  return `${action}:${ip}`;
}

export function zodFieldErrors(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}

/**
 * Only allow same-origin relative redirect targets — prevents open redirects.
 */
export function safeCallbackUrl(raw: FormDataEntryValue | null): string {
  if (
    typeof raw === "string" &&
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !raw.includes("://")
  ) {
    return raw;
  }
  return "/dashboard";
}
