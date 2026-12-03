
"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { FormState } from "@/types/actions";

function err(message: string): FormState {
  return { status: "error", message };
}

// =============================================================================
// Phase 05 — billing server actions
// =============================================================================

export async function cancelSubscriptionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/billing");
  const subscriptionId = String(formData.get("subscriptionId") ?? "");
  if (!subscriptionId) return err("Missing subscription.");

  const { requestCancellation } = await import("@/modules/billing/service");
  const result = await requestCancellation(user.id, subscriptionId);
  if (!result.ok) return err(result.error.message);
  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard/billing/subscription");
  return {
    status: "success",
    message: "Renewal cancelled — access continues until the end of the paid period.",
  };
}

export async function adminCreatePlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships/plans");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");

  const { parseMajorToMinor } = await import("@/modules/billing/money");
  const db = (await import("@/lib/db")).db;
  const { slugify } = await import("@/lib/slug");

  const name = String(formData.get("name") ?? "").trim();
  const slugRaw = String(formData.get("slug") ?? "").trim();
  const slug = slugRaw || slugify(name);
  const description = String(formData.get("description") ?? "").trim();
  const interval = String(formData.get("interval") ?? "MONTHLY");
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const status = formData.get("status") === "ACTIVE" ? "ACTIVE" : "INACTIVE";
  const features = formData
    .getAll("features")
    .map((f) => String(f))
    .filter(Boolean);

  if (name.length < 2 || name.length > 60) return err("Plan name must be 2–60 characters.");
  if (!["MONTHLY", "QUARTERLY", "YEARLY", "ONE_TIME"].includes(interval)) return err("Unknown interval.");
  const amountMinor = amountRaw === "" ? 0 : parseMajorToMinor(amountRaw);
  if (amountMinor === null) return err("Amount must be a valid major-unit number (e.g. 12500.50).");
  if (features.length === 0) return err("Select at least one feature.");

  const clash = await db.membershipPlan.findUnique({ where: { slug }, select: { id: true } });
  if (clash) return err("A plan with that slug already exists.");

  const plan = await db.membershipPlan.create({
    data: {
      slug,
      name,
      description,
      currency: "NGN",
      amountMinor,
      interval: interval as "MONTHLY" | "QUARTERLY" | "YEARLY" | "ONE_TIME",
      features,
      status: status as "ACTIVE" | "INACTIVE",
    },
    select: { id: true, slug: true },
  });

  await (await import("@/lib/audit")).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "plan.created",
    targetType: "membership_plan",
    targetId: plan.id,
    metadata: { slug: plan.slug, amountMinor, interval, features },
  });

  // Sync the provider plan for recurring intervals when the provider is configured.
  const { syncPlanToProvider } = await import("@/modules/billing/plans");
  const sync = await syncPlanToProvider(plan.id);
  if (!sync.ok) {
    return { status: "success", message: `Plan created. Provider sync pending: ${sync.error.message}` };
  }

  revalidatePath("/admin/memberships/plans");
  revalidatePath("/pricing");
  return { status: "success", message: `Plan “${name}” created${sync.ok ? " and synced to the provider." : "."}` };
}

export async function adminUpdatePlanStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships/plans");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const planId = String(formData.get("planId") ?? "");
  const status = formData.get("status") === "ACTIVE" ? "ACTIVE" : "INACTIVE";

  const db = (await import("@/lib/db")).db;
  const plan = await db.membershipPlan.findUnique({ where: { id: planId }, select: { id: true, slug: true } });
  if (!plan) return err("Plan not found.");
  await db.membershipPlan.update({ where: { id: planId }, data: { status: status as "ACTIVE" | "INACTIVE" } });
  await (await import("@/lib/audit")).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "plan.status_changed",
    targetType: "membership_plan",
    targetId: planId,
    metadata: { to: status },
  });
  revalidatePath("/admin/memberships/plans");
  revalidatePath("/pricing");
  return { status: "success", message: `Plan ${plan.slug} ${status === "ACTIVE" ? "activated" : "deactivated"}.` };
}

export async function adminUpdatePlanPriceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships/plans");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const planId = String(formData.get("planId") ?? "");
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const { parseMajorToMinor } = await import("@/modules/billing/money");
  const amountMinor = parseMajorToMinor(amountRaw);
  if (amountMinor === null) return err("Enter a valid major-unit amount (e.g. 12500).");

  const db = (await import("@/lib/db")).db;
  const plan = await db.membershipPlan.findUnique({ where: { id: planId }, select: { id: true, slug: true } });
  if (!plan) return err("Plan not found.");
  await db.membershipPlan.update({ where: { id: planId }, data: { amountMinor } });
  await (await import("@/lib/audit")).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "plan.price_changed",
    targetType: "membership_plan",
    targetId: planId,
    metadata: { amountMinor },
  });

  const { syncPlanToProvider } = await import("@/modules/billing/plans");
  await syncPlanToProvider(planId);
  revalidatePath("/admin/memberships/plans");
  revalidatePath("/pricing");
  return { status: "success", message: `Price for “${plan.slug}” updated to ${amountMinor} minor units and synced.` };
}

export async function adminRetryWebhookAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/webhooks");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const eventId = String(formData.get("eventId") ?? "");
  const db = (await import("@/lib/db")).db;
  const event = await db.webhookEvent.findUnique({ where: { id: eventId }, select: { id: true, eventType: true, payload: true, status: true } });
  if (!event) return err("Event not found.");
  if (event.status === "PROCESSED") return err("Event already processed.");

  const { reprocessWebhookEvent } = await import("@/modules/billing/service");
  const outcome = await reprocessWebhookEvent(event.id);
  revalidatePath("/admin/webhooks");
  return outcome.ok
    ? { status: "success", message: `Event reprocessed → ${outcome.data.status}.` }
    : err(outcome.error.message);
}

export async function adminReconcilePaymentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/payments");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const paymentId = String(formData.get("paymentId") ?? "");
  const { reconcilePayment } = await import("@/modules/billing/service");
  const result = await reconcilePayment(user.id, paymentId);
  revalidatePath(`/admin/payments/${paymentId}`);
  revalidatePath("/admin/payments");
  return result.ok ? { status: "success", message: result.data.message } : err(result.error.message);
}

export async function adminRequestRefundAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/payments");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const paymentId = String(formData.get("paymentId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const { requestRefund } = await import("@/modules/billing/service");
  const { parseMajorToMinor } = await import("@/modules/billing/money");
  const amountMinor = amountRaw === "" ? undefined : parseMajorToMinor(amountRaw) ?? undefined;
  const result = await requestRefund({ adminId: user.id, paymentId, amountMinor, reason });
  revalidatePath(`/admin/payments/${paymentId}`);
  revalidatePath("/admin/refunds");
  return result.ok
    ? { status: "success", message: `Refund recorded (${result.data.status}) — provider confirmation updates it via webhook.` }
    : err(result.error.message);
}

export async function adminGrantEntitlementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const feature = String(formData.get("feature") ?? "");
  const days = Number(formData.get("days") ?? 30);
  const reason = String(formData.get("reason") ?? "").trim();
  if (!email || !reason) return err("Email and reason are required.");

  const db = (await import("@/lib/db")).db;
  const target = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!target) return err("No account with that email.");

  const { adminGrantEntitlement } = await import("@/modules/billing/entitlements");
  const result = await adminGrantEntitlement({
    userId: target.id,
    feature: feature as Parameters<typeof adminGrantEntitlement>[0]["feature"],
    grantedById: user.id,
    days: Number.isFinite(days) ? days : 30,
    reason,
  });
  revalidatePath("/admin/memberships");
  return result.ok ? { status: "success", message: `Entitlement granted for ${days} days (audited).` } : err(result.error.message);
}
