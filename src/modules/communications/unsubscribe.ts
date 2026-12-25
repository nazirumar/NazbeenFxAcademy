import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { writeAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  verifyUnsubscribeToken,
  type UnsubscribePayload,
  type UnsubscribeCategory,
} from "./unsubscribe-token";

const log = logger.child("communications:unsubscribe");

export function previewUnsubscribe(token: string): UnsubscribePayload | null {
  return verifyUnsubscribeToken(token, env.AUTH_SECRET);
}

/** Applies an opt-out to optional-email preferences only (transactional/security mail is unaffected). */
export async function applyUnsubscribe(
  token: string,
  requestedCategories?: UnsubscribeCategory[],
): Promise<{ ok: true; categories: UnsubscribeCategory[] } | { ok: false; message: string }> {
  const payload = previewUnsubscribe(token);
  if (!payload) return { ok: false, message: "This unsubscribe link is invalid or has expired." };
  const categories = (requestedCategories?.length ? requestedCategories : payload.categories).filter(
    (category) => payload.categories.includes(category),
  );
  if (categories.length === 0) {
    return { ok: false, message: "No valid categories selected for this link." };
  }

  const current = await db.userPreference.findUnique({ where: { userId: payload.userId } });
  let notifyEducationalEmails = current?.notifyEducationalEmails ?? false;
  let notifyPromotionalEmails = current?.notifyPromotionalEmails ?? false;

  if (categories.includes("all") || categories.includes("promotional")) {
    notifyPromotionalEmails = false;
  }
  if (categories.includes("all") || categories.includes("educational")) {
    notifyEducationalEmails = false;
  }

  await db.userPreference.upsert({
    where: { userId: payload.userId },
    update: { notifyEducationalEmails, notifyPromotionalEmails },
    create: {
      userId: payload.userId,
      notifyEducationalEmails,
      notifyPromotionalEmails,
    },
  });

  try {
    await writeAudit({
      actorId: payload.userId,
      action: "communications.unsubscribe",
      targetType: "UserPreference",
      targetId: payload.userId,
      metadata: { categories },
    });
  } catch (error) {
    log.warn("unsubscribe audit failed", { error: String(error) });
  }
  return { ok: true, categories };
}
