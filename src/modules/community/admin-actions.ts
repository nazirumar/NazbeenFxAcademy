"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { fail, ok, type ApiResult } from "@/types/api";
import {
  upsertSpace, setSpaceStatus, reorderSpaces, updateCommunitySettings,
} from "@/modules/community/spaces";
import type { CommunityPosting, CommunitySpaceKind, CommunitySpaceStatus } from "@prisma/client";

/**
 * Admin community server actions (Phase 10). The /admin layout already
 * requires ADMIN rank; every action re-checks in the service layer.
 */

const spaceSchema = z.object({
  id: z.string().optional(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, "2-41 lowercase letters, numbers or dashes"),
  name: z.string().trim().min(3).max(60),
  description: z.string().trim().min(5).max(500),
  kind: z.enum(["GENERAL", "COURSE"]),
  courseId: z.string().optional().nullable(),
  posting: z.enum(["OPEN", "STAFF_ONLY"]),
});

export async function upsertSpaceAction(input: {
  id?: string;
  slug: string;
  name: string;
  description: string;
  kind: CommunitySpaceKind;
  courseId?: string | null;
  posting: CommunityPosting;
}): Promise<ApiResult<{ id: string; slug: string }>> {
  const admin = await requireAuthenticatedUser("/admin/community/spaces");
  const limiter = await rateLimit(`community:admin:${admin.id}`, API_RATE_LIMITS.communityMutate);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many admin actions this hour — try again later.");
  const parsed = spaceSchema.safeParse(input);
  if (!parsed.success) {
    return fail("VALIDATION", parsed.error.issues[0]?.message ?? "Check the space fields.");
  }
  const result = await upsertSpace(admin, {
    ...(parsed.data.id ? { id: parsed.data.id } : {}),
    slug: parsed.data.slug,
    name: parsed.data.name,
    description: parsed.data.description,
    kind: parsed.data.kind as CommunitySpaceKind,
    courseId: parsed.data.courseId ?? null,
    posting: parsed.data.posting as CommunityPosting,
  });
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/community/spaces");
  revalidatePath("/community/spaces");
  return ok(result.data);
}

export async function setSpaceStatusAction(input: { id: string; status: CommunitySpaceStatus }): Promise<ApiResult<{ id: string }>> {
  const admin = await requireAuthenticatedUser("/admin/community/spaces");
  const result = await setSpaceStatus(admin, input.id, input.status);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/community/spaces");
  revalidatePath("/community/spaces");
  return ok(result.data);
}

export async function reorderSpacesAction(orderedIds: string[]): Promise<ApiResult<{ count: number }>> {
  const admin = await requireAuthenticatedUser("/admin/community/spaces");
  const result = await reorderSpaces(admin, orderedIds);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/community/spaces");
  revalidatePath("/community/spaces");
  return ok(result.data);
}

export async function updateCommunitySettingsAction(input: {
  postingEnabled?: boolean;
  guidelinesMd?: string | null;
}): Promise<ApiResult<{ postingEnabled: boolean }>> {
  const admin = await requireAuthenticatedUser("/admin/community/settings");
  const result = await updateCommunitySettings(admin, input);
  if (!result.ok) return fail(result.code as "VALIDATION", result.message);
  revalidatePath("/admin/community/settings");
  revalidatePath("/community/guidelines");
  return ok(result.data);
}
