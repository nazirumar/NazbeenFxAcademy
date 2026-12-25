"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/authorization";
import type { CommunicationAudience } from "@prisma/client";
import type { ApiErrorShape, ApiResult } from "@/types/api";
import {
  getEmailTemplate,
  listEmailTemplates,
  saveEmailTemplate,
  sendTemplateTest,
  setEmailTemplateEnabled,
  type CommDenial,
  type EmailTemplateInput,
} from "./service";
import {
  archiveAnnouncement,
  estimateCommunicationAudience,
  publishAnnouncement,
  saveAnnouncement,
  type AnnouncementInput,
} from "./announcements";

function deny(): ApiResult<never> {
  return { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in as an administrator." } };
}

function adapt<T>(result: { ok: true; data: T } | CommDenial): ApiResult<T> {
  if (result.ok) return { ok: true, data: result.data };
  return { ok: false, error: { code: result.code as ApiErrorShape["code"], message: result.message } };
}

type DataOf<T> = T extends { ok: true; data: infer D } ? D : never;

export async function listEmailTemplatesAction(): Promise<
  ApiResult<DataOf<Awaited<ReturnType<typeof listEmailTemplates>>>>
> {
  const user = await getCurrentUser();
  if (!user) return deny();
  return adapt(await listEmailTemplates(user));
}

export async function getEmailTemplateAction(id: string) {
  const user = await getCurrentUser();
  if (!user) return deny();
  return adapt(await getEmailTemplate(user, id));
}

export async function saveEmailTemplateAction(input: EmailTemplateInput) {
  const user = await getCurrentUser();
  if (!user) return deny();
  const result = adapt(await saveEmailTemplate(user, input));
  if (result.ok) {
    revalidatePath("/admin/communications/email-templates");
    revalidatePath("/admin/communications");
  }
  return result;
}

export async function setEmailTemplateEnabledAction(id: string, enabled: boolean) {
  const user = await getCurrentUser();
  if (!user) return deny();
  const result = adapt(await setEmailTemplateEnabled(user, id, enabled));
  if (result.ok) revalidatePath("/admin/communications/email-templates");
  return result;
}

export async function sendTemplateTestAction(input: { templateId: string; to: string }) {
  const user = await getCurrentUser();
  if (!user) return deny();
  return adapt(await sendTemplateTest(user, input));
}

export async function estimateCommunicationAudienceAction(
  audience: CommunicationAudience,
  audienceRef?: string | null,
) {
  const user = await getCurrentUser();
  if (!user) return deny();
  return adapt(await estimateCommunicationAudience(user, audience, audienceRef));
}

export async function saveAnnouncementAction(input: AnnouncementInput) {
  const user = await getCurrentUser();
  if (!user) return deny();
  const result = adapt(await saveAnnouncement(user, input));
  if (result.ok) {
    revalidatePath("/admin/communications/announcements");
    revalidatePath("/admin/communications");
  }
  return result;
}

export async function publishAnnouncementAction(id: string, confirmed: boolean) {
  const user = await getCurrentUser();
  if (!user) return deny();
  const result = adapt(await publishAnnouncement(user, id, confirmed));
  if (result.ok) {
    revalidatePath("/admin/communications/announcements");
    revalidatePath("/admin/communications");
  }
  return result;
}

export async function archiveAnnouncementAction(id: string) {
  const user = await getCurrentUser();
  if (!user) return deny();
  const result = adapt(await archiveAnnouncement(user, id));
  if (result.ok) {
    revalidatePath("/admin/communications/announcements");
    revalidatePath("/admin/communications");
  }
  return result;
}
