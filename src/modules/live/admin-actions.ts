"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { fail, ok, type ApiResult } from "@/types/api";
import { upsertProvider } from "@/modules/live/providers";
import { db } from "@/lib/db";
import type { LiveProviderKind } from "@prisma/client";

/** Admin-only live-learning actions. Provider/category settings gate on
 * platform:settings in the service layer. */
export async function upsertProviderAction(input: {
  id?: string;
  slug: string;
  name: string;
  kind: LiveProviderKind;
  allowedDomains: string[];
  enabled: boolean;
}): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/live/providers");
  const result = await upsertProvider(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/live/providers");
  return ok(result.data);
}

export async function createCategoryAction(input: { slug: string; name: string }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/live/settings");
  if (!hasPermission(admin as never, "platform:settings")) {
    return fail("FORBIDDEN", "Admin access required.");
  }
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) return fail("VALIDATION", "Slug: 2-41 lowercase letters, numbers or dashes.");
  if (input.name.trim().length < 2 || input.name.trim().length > 60) return fail("VALIDATION", "Name: 2-60 characters.");
  const clash = await db.liveSessionCategory.findUnique({ where: { slug }, select: { id: true } });
  if (clash) return fail("CONFLICT", "That slug is already in use.");
  const created = await db.liveSessionCategory.create({ data: { slug, name: input.name.trim() }, select: { id: true } });
  revalidatePath("/admin/live/settings");
  return ok(created);
}
