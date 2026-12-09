"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";

/**
 * Marks a stored contact message HANDLED (or back to NEW). The message itself
 * is never edited or deleted, so the record stays truthful; authorization is
 * re-checked here rather than trusting the rendered page.
 */
export async function setContactMessageStatusAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor || !hasPermission(actor, "platform:access")) {
    return;
  }

  const id = String(formData.get("messageId") ?? "");
  const nextStatus = formData.get("nextStatus") === "HANDLED" ? "HANDLED" : "NEW";
  if (!id) return;

  const message = await db.contactMessage.findUnique({
    where: { id },
    select: { id: true, status: true, email: true },
  });
  if (!message) return;

  await db.contactMessage.update({
    where: { id: message.id },
    data:
      nextStatus === "HANDLED"
        ? { status: "HANDLED", handledAt: new Date(), handledById: actor.id }
        : { status: "NEW", handledAt: null, handledById: null },
  });

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: nextStatus === "HANDLED" ? "contact.message_handled" : "contact.message_reopened",
    targetType: "contactMessage",
    targetId: message.id,
    targetEmail: message.email,
    metadata: { previousStatus: message.status },
  });

  revalidatePath("/admin/messages");
}
