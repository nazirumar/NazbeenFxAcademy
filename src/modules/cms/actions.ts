"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { fail, ok, type ApiResult } from "@/types/api";
import {
  archiveCmsPage,
  createCmsPage,
  importStaticAboutPage,
  importStaticContactPage,
  importStaticFaqPage,
  importStaticHomePage,
  importStaticResourcesPage,
  publishCmsPage,
  registerMediaAsset,
  removeMediaAsset,
  restoreCmsPageRevision,
  saveCmsPage,
  submitCmsPageForReview,
  updateMediaAsset,
  type CmsResult,
  type CmsStatus,
} from "@/modules/cms/service";
import type { CmsPageInput } from "@/modules/cms/schemas";

/**
 * CMS server actions. The session is resolved here and authorization is
 * re-checked inside every service call — client input never decides access.
 * These actions are a prepared API surface; routes/pages are added in a later
 * slice after the additive migration is deployed.
 */

type CmsActionInput = Omit<CmsPageInput, "status">;

function toApiResult<T>(result: CmsResult<T>): ApiResult<T> {
  if (result.ok) return ok(result.data);
  return fail(result.code, result.message);
}

function revalidateCms(): void {
  revalidatePath("/admin/cms");
  revalidatePath("/admin/media");
  revalidatePath("/admin/brand");
  revalidatePath("/");
  revalidatePath("/faq");
  revalidatePath("/about");
  revalidatePath("/contact");
  revalidatePath("/resources");
  revalidatePath("/sitemap.xml");
}

export async function createCmsPageAction(input: CmsActionInput): Promise<ApiResult<{ key: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await createCmsPage(actor, input);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function importFaqPageAction(): Promise<ApiResult<{ key: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await importStaticFaqPage(actor);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function importAboutPageAction(): Promise<ApiResult<{ key: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await importStaticAboutPage(actor);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function importContactPageAction(): Promise<ApiResult<{ key: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await importStaticContactPage(actor);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function importResourcesPageAction(): Promise<ApiResult<{ key: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await importStaticResourcesPage(actor);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function importHomePageAction(): Promise<ApiResult<{ key: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await importStaticHomePage(actor);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function saveCmsPageAction(
  key: string,
  input: CmsActionInput,
): Promise<ApiResult<{ key: string; status: CmsStatus }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await saveCmsPage(actor, key, input);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function submitCmsPageForReviewAction(
  key: string,
): Promise<ApiResult<{ key: string; status: CmsStatus }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await submitCmsPageForReview(actor, key);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function publishCmsPageAction(key: string): Promise<ApiResult<{ key: string; publishedAt: Date }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await publishCmsPage(actor, key);
  if (result.ok) {
    revalidateCms();
    revalidatePath(`/pages/${result.data.key}`);
  }
  return toApiResult(result);
}

export async function archiveCmsPageAction(key: string): Promise<ApiResult<{ key: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await archiveCmsPage(actor, key);
  if (result.ok) {
    revalidateCms();
    revalidatePath(`/pages/${result.data.key}`);
  }
  return toApiResult(result);
}

export async function restoreCmsPageRevisionAction(
  key: string,
  revisionId: string,
): Promise<ApiResult<{ key: string; status: CmsStatus }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await restoreCmsPageRevision(actor, key, revisionId);
  if (result.ok) {
    revalidateCms();
    revalidatePath(`/pages/${key}`);
  }
  return toApiResult(result);
}

export async function updateMediaAssetAction(
  id: string,
  input: { altText?: string; caption?: string | null },
): Promise<ApiResult<{ id: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await updateMediaAsset(actor, id, input);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function registerMediaAssetAction(input: unknown): Promise<ApiResult<{ id: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await registerMediaAsset(actor, input);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}

export async function removeMediaAssetAction(
  id: string,
  options?: { force?: boolean },
): Promise<ApiResult<{ id: string }>> {
  const actor = await requireAuthenticatedUser("/admin/settings");
  const result = await removeMediaAsset(actor, id, options);
  if (result.ok) revalidateCms();
  return toApiResult(result);
}
