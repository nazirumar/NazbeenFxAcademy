"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { setSetting } from "@/modules/admin/platform";
import { BRAND_SETTING_KEYS, validateBrandSettingValue } from "@/modules/brand/config";
import { fail, ok, type ApiResult } from "@/types/api";

/**
 * Brand settings are ordinary PlatformSetting rows; this action only accepts
 * the known brand keys and re-checks authorization server-side on every call.
 * All values are validated before any row is written.
 */
export async function saveBrandSettingsAction(
  input: Record<string, string>,
): Promise<ApiResult<{ count: number }>> {
  const actor = await requireAuthenticatedUser("/admin/brand");
  const allowed = new Set<string>(BRAND_SETTING_KEYS);
  const entries = Object.entries(input).filter(([key]) => allowed.has(key));
  if (entries.length === 0) return fail("VALIDATION", "No recognized brand settings were supplied.");
  for (const [key, value] of entries) {
    if (typeof value !== "string") return fail("VALIDATION", "Invalid brand setting value.");
    const error = validateBrandSettingValue(key, value.trim());
    if (error) return fail("VALIDATION", error);
  }
  for (const [key, value] of entries) {
    const result = await setSetting(actor, { key, value: value.trim() });
    if (!result.ok) return fail("VALIDATION" as never, result.message);
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin/brand");
  revalidatePath("/admin/media");
  return ok({ count: entries.length });
}
