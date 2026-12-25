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

export async function cancelSubscriptionAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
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

export async function adminCreatePlanAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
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
  if (!["MONTHLY", "QUARTERLY", "YEARLY", "ONE_TIME"].includes(interval))
    return err("Unknown interval.");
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

  await (
    await import("@/lib/audit")
  ).writeAudit({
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
    return {
      status: "success",
      message: `Plan created. Provider sync pending: ${sync.error.message}`,
    };
  }

  revalidatePath("/admin/memberships/plans");
  revalidatePath("/pricing");
  return {
    status: "success",
    message: `Plan “${name}” created${sync.ok ? " and synced to the provider." : "."}`,
  };
}

export async function adminUpdatePlanStatusAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships/plans");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const planId = String(formData.get("planId") ?? "");
  const status = formData.get("status") === "ACTIVE" ? "ACTIVE" : "INACTIVE";

  const db = (await import("@/lib/db")).db;
  const plan = await db.membershipPlan.findUnique({
    where: { id: planId },
    select: { id: true, slug: true },
  });
  if (!plan) return err("Plan not found.");
  await db.membershipPlan.update({
    where: { id: planId },
    data: { status: status as "ACTIVE" | "INACTIVE" },
  });
  await (
    await import("@/lib/audit")
  ).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "plan.status_changed",
    targetType: "membership_plan",
    targetId: planId,
    metadata: { to: status },
  });
  revalidatePath("/admin/memberships/plans");
  revalidatePath("/pricing");
  return {
    status: "success",
    message: `Plan ${plan.slug} ${status === "ACTIVE" ? "activated" : "deactivated"}.`,
  };
}

export async function adminUpdatePlanPriceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships/plans");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const planId = String(formData.get("planId") ?? "");
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const { parseMajorToMinor } = await import("@/modules/billing/money");
  const amountMinor = parseMajorToMinor(amountRaw);
  if (amountMinor === null) return err("Enter a valid major-unit amount (e.g. 12500).");

  const db = (await import("@/lib/db")).db;
  const plan = await db.membershipPlan.findUnique({
    where: { id: planId },
    select: { id: true, slug: true },
  });
  if (!plan) return err("Plan not found.");
  await db.membershipPlan.update({ where: { id: planId }, data: { amountMinor } });
  await (
    await import("@/lib/audit")
  ).writeAudit({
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
  return {
    status: "success",
    message: `Price for “${plan.slug}” updated to ${amountMinor} minor units and synced.`,
  };
}

export async function adminRetryWebhookAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/webhooks");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const eventId = String(formData.get("eventId") ?? "");
  const db = (await import("@/lib/db")).db;
  const event = await db.webhookEvent.findUnique({
    where: { id: eventId },
    select: { id: true, eventType: true, payload: true, status: true },
  });
  if (!event) return err("Event not found.");
  if (event.status === "PROCESSED") return err("Event already processed.");

  const { reprocessWebhookEvent } = await import("@/modules/billing/service");
  const outcome = await reprocessWebhookEvent(user.id, event.id);
  revalidatePath("/admin/webhooks");
  return outcome.ok
    ? { status: "success", message: `Event reprocessed → ${outcome.data.status}.` }
    : err(outcome.error.message);
}

export async function adminReconcilePaymentAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/payments");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const paymentId = String(formData.get("paymentId") ?? "");
  const { reconcilePayment } = await import("@/modules/billing/service");
  const result = await reconcilePayment(user.id, paymentId);
  revalidatePath(`/admin/payments/${paymentId}`);
  revalidatePath("/admin/payments");
  return result.ok
    ? { status: "success", message: result.data.message }
    : err(result.error.message);
}

export async function adminRequestRefundAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/payments");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const paymentId = String(formData.get("paymentId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const { requestRefund } = await import("@/modules/billing/service");
  const { parseMajorToMinor } = await import("@/modules/billing/money");
  const amountMinor = amountRaw === "" ? undefined : (parseMajorToMinor(amountRaw) ?? undefined);
  const result = await requestRefund({ adminId: user.id, paymentId, amountMinor, reason });
  revalidatePath(`/admin/payments/${paymentId}`);
  revalidatePath("/admin/refunds");
  return result.ok
    ? {
        status: "success",
        message: `Refund recorded (${result.data.status}) — provider confirmation updates it via webhook.`,
      }
    : err(result.error.message);
}

export async function adminCreateCouponAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships/coupons");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");

  const { normalizeCouponCode } = await import("@/modules/billing/coupons");
  const { parseMajorToMinor } = await import("@/modules/billing/money");
  const db = (await import("@/lib/db")).db;

  const code = normalizeCouponCode(String(formData.get("code") ?? ""));
  const description = String(formData.get("description") ?? "").trim();
  const kind = formData.get("kind") === "FIXED" ? "FIXED" : "PERCENT";
  const percentRaw = String(formData.get("percentOff") ?? "").trim();
  const amountRaw = String(formData.get("amountOff") ?? "").trim();
  const planSlugs = formData
    .getAll("planSlugs")
    .map((slug) => String(slug))
    .filter(Boolean);
  const maxRedemptionsRaw = String(formData.get("maxRedemptions") ?? "").trim();
  const perUserRaw = String(formData.get("maxRedemptionsPerUser") ?? "").trim();
  const startsRaw = String(formData.get("startsAt") ?? "").trim();
  const endsRaw = String(formData.get("endsAt") ?? "").trim();

  if (code.length < 3 || code.length > 32)
    return err("Code must be 3–32 characters (letters, digits, - or _).");
  if (description.length > 280) return err("Description must be 280 characters or fewer.");

  let percentOff: number | null = null;
  let amountOffMinor: number | null = null;
  if (kind === "PERCENT") {
    const percent = Number(percentRaw);
    if (!Number.isInteger(percent) || percent < 1 || percent > 99) {
      return err(
        "Percent discount must be a whole number from 1 to 99 — checkout cannot process a 100% discount.",
      );
    }
    percentOff = percent;
  } else {
    const amountMinor = parseMajorToMinor(amountRaw);
    if (amountMinor === null || amountMinor <= 0)
      return err("Fixed discount must be a positive amount.");
    amountOffMinor = amountMinor;
  }

  let maxRedemptions: number | null = null;
  if (maxRedemptionsRaw) {
    const parsed = Number(maxRedemptionsRaw);
    if (!Number.isInteger(parsed) || parsed < 1)
      return err("Total redemption limit must be a positive whole number.");
    maxRedemptions = parsed;
  }
  const perUser = perUserRaw ? Number(perUserRaw) : 1;
  if (!Number.isInteger(perUser) || perUser < 1 || perUser > 1000) {
    return err("Per-account limit must be a whole number from 1 to 1000.");
  }

  const startsAt = startsRaw ? new Date(startsRaw) : null;
  const endsAt = endsRaw ? new Date(endsRaw) : null;
  if (startsAt && Number.isNaN(startsAt.getTime())) return err("The start date is not valid.");
  if (endsAt && Number.isNaN(endsAt.getTime())) return err("The end date is not valid.");
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    return err("The end date must be after the start date.");
  }

  const plans = await db.membershipPlan.findMany({ select: { slug: true } });
  const knownSlugs = new Set(plans.map((plan) => plan.slug));
  if (planSlugs.some((slug) => !knownSlugs.has(slug)))
    return err("One of the selected plans no longer exists.");

  const clash = await db.coupon.findUnique({ where: { code }, select: { id: true } });
  if (clash) return err("A coupon with that code already exists.");

  const coupon = await db.coupon.create({
    data: {
      code,
      description: description || null,
      kind,
      percentOff,
      amountOffMinor,
      currency: kind === "FIXED" ? "NGN" : null,
      planSlugs,
      maxRedemptions,
      maxRedemptionsPerUser: perUser,
      startsAt,
      endsAt,
      createdById: user.id,
    },
    select: { id: true, code: true },
  });

  await (
    await import("@/lib/audit")
  ).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "coupon.created",
    targetType: "coupon",
    targetId: coupon.id,
    metadata: {
      code: coupon.code,
      kind,
      percentOff,
      amountOffMinor,
      planSlugs,
      maxRedemptions,
      perUser,
    },
  });

  revalidatePath("/admin/memberships/coupons");
  return { status: "success", message: `Coupon “${coupon.code}” created.` };
}

export async function adminUpdateCouponStatusAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships/coupons");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const couponId = String(formData.get("couponId") ?? "");
  const status = formData.get("status") === "ACTIVE" ? "ACTIVE" : "INACTIVE";

  const db = (await import("@/lib/db")).db;
  const coupon = await db.coupon.findUnique({
    where: { id: couponId },
    select: { id: true, code: true },
  });
  if (!coupon) return err("Coupon not found.");
  await db.coupon.update({ where: { id: couponId }, data: { status } });
  await (
    await import("@/lib/audit")
  ).writeAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "coupon.status_changed",
    targetType: "coupon",
    targetId: couponId,
    metadata: { code: coupon.code, to: status },
  });
  revalidatePath("/admin/memberships/coupons");
  return {
    status: "success",
    message: `Coupon ${coupon.code} ${status === "ACTIVE" ? "activated" : "deactivated"}.`,
  };
}

export async function redeemGiftAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const code = String(formData.get("code") ?? "").trim();
  if (!code) return err("Missing gift code.");
  const user = await requireAuthenticatedUser(`/gift/${encodeURIComponent(code)}`);

  const { redeemGift } = await import("@/modules/billing/gifts");
  const result = await redeemGift({ code, userId: user.id, userEmail: user.email ?? "" });
  if (!result.ok) return err(result.error.message);

  revalidatePath(`/gift/${code}`);
  revalidatePath("/dashboard/billing");
  return {
    status: "success",
    message: `Your ${result.data.planName} gift is active.`,
  };
}

export async function adminGrantEntitlementAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireAuthenticatedUser("/admin/memberships");
  if (!hasMinimumRole({ role: user.role }, "ADMIN")) return err("Admin access required.");
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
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
  return result.ok
    ? { status: "success", message: `Entitlement granted for ${days} days (audited).` }
    : err(result.error.message);
}
