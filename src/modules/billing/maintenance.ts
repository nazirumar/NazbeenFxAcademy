import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { createNotification } from "@/lib/notifications";
import { expireGifts } from "@/modules/billing/gifts";
import { CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";

/**
 * Scheduled subscription maintenance.
 *
 * Two honest jobs, both idempotent enough to re-run:
 *
 * 1. Expiry: subscriptions whose paid period ended are marked EXPIRED. This
 *    mirrors the per-user opportunistic sweep in `entitlements.ts`, but runs
 *    globally so access state does not depend on the member visiting a page.
 * 2. Renewal reminders: a notice 2–3 days before the period ends. Whether it
 *    "renews automatically" is stated only when the provider subscription
 *    code exists; otherwise the member is told to renew manually. No message
 *    ever claims a payment succeeded.
 * 3. Gift expiry: purchased gifts that were never redeemed past their
 *    deadline are marked EXPIRED so the code cannot be claimed later.
 *
 * Email is opt-in (`UserPreference.notifyEmail`); the in-app notification is
 * always written. Dates are formatted in the member's own IANA timezone.
 */

const log = logger.child("billing:maintenance");
const DAY_MS = 86_400_000;

export const RENEWAL_REMINDER_TITLE = "Your subscription renews soon";
const RENEWAL_ACTION_URL = "/dashboard/billing/subscription";

/** The reminder window: periods ending 2–3 days from `now` (24h wide, daily cron). */
export function renewalReminderWindow(now: Date): { from: Date; to: Date } {
  return {
    from: new Date(now.getTime() + 2 * DAY_MS),
    to: new Date(now.getTime() + 3 * DAY_MS),
  };
}

/** Integer minor units → display string using the currency's real decimals. */
export function formatMinorAmount(amountMinor: number, currency: string): string {
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  try {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(
      amountMinor / 10 ** decimals,
    );
  } catch {
    return `${amountMinor} ${currency} (minor units)`;
  }
}

function formatDate(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: timezone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(date);
  }
}

export interface SubscriptionMaintenanceOutcome {
  expired: number;
  reminders: number;
  emailed: number;
  skipped: number;
  giftsExpired: number;
}

export async function runSubscriptionMaintenance(
  now: Date = new Date(),
): Promise<SubscriptionMaintenanceOutcome> {
  const expired = await expireOverdueSubscriptions(now);
  const reminders = await sendRenewalReminders(now);
  const giftsExpired = await expireGifts(now);
  return {
    expired: expired.count,
    reminders: reminders.created,
    emailed: reminders.emailed,
    skipped: reminders.skipped,
    giftsExpired,
  };
}

/** Marks paid-through periods that have ended as EXPIRED and tells the member. */
async function expireOverdueSubscriptions(now: Date): Promise<{ count: number; emailed: number }> {
  const overdue = await db.subscription.findMany({
    where: { status: { in: ["ACTIVE", "PAST_DUE"] }, paidThrough: { lt: now } },
    select: {
      id: true,
      userId: true,
      plan: { select: { name: true } },
      user: {
        select: {
          email: true,
          name: true,
          preferences: { select: { notifyEmail: true, timezone: true } },
        },
      },
    },
    take: 200,
  });
  if (overdue.length === 0) return { count: 0, emailed: 0 };

  await db.subscription.updateMany({
    where: { id: { in: overdue.map((row) => row.id) } },
    data: { status: "EXPIRED", expiredAt: now },
  });

  let emailed = 0;
  for (const row of overdue) {
    const timezone = row.user.preferences?.timezone ?? "UTC";
    const message = `Your ${row.plan.name} access ended on ${formatDate(now, timezone)}. Renew from Billing whenever you want to continue.`;
    await createNotification({
      userId: row.userId,
      type: "SUBSCRIPTION_UPDATE",
      title: "Your subscription has expired",
      message,
      actionUrl: RENEWAL_ACTION_URL,
    });
    if (row.user.preferences?.notifyEmail) {
      const result = await sendEmail({
        to: row.user.email,
        subject: `${row.plan.name} access ended`,
        text: `${row.user.name ? `Hi ${row.user.name},\n\n` : ""}${message}\n\nYou can renew any time from the billing page.`,
      }).catch(() => null);
      if (result?.delivered) emailed += 1;
    }
  }

  return { count: overdue.length, emailed };
}

/** One reminder per subscription period, deduped against recent notifications. */
async function sendRenewalReminders(
  now: Date,
): Promise<{ created: number; emailed: number; skipped: number }> {
  const { from, to } = renewalReminderWindow(now);
  const renewing = await db.subscription.findMany({
    where: { status: "ACTIVE", paidThrough: { gte: from, lt: to } },
    select: {
      id: true,
      userId: true,
      amountMinor: true,
      currency: true,
      paidThrough: true,
      providerSubscriptionCode: true,
      plan: { select: { name: true } },
      user: {
        select: {
          email: true,
          name: true,
          preferences: { select: { notifyEmail: true, timezone: true } },
        },
      },
    },
    take: 200,
  });
  if (renewing.length === 0) return { created: 0, emailed: 0, skipped: 0 };

  const recent = await db.notification.findMany({
    where: {
      userId: { in: renewing.map((row) => row.userId) },
      type: "SUBSCRIPTION_UPDATE",
      title: RENEWAL_REMINDER_TITLE,
      createdAt: { gte: new Date(now.getTime() - 2 * DAY_MS) },
    },
    select: { userId: true },
  });
  const alreadyNotified = new Set(recent.map((row) => row.userId));

  let created = 0;
  let emailed = 0;
  let skipped = 0;
  for (const row of renewing) {
    if (alreadyNotified.has(row.userId)) {
      skipped += 1;
      continue;
    }
    const timezone = row.user.preferences?.timezone ?? "UTC";
    const when = row.paidThrough
      ? formatDate(row.paidThrough, timezone)
      : "the end of the paid period";
    const amount = formatMinorAmount(row.amountMinor, row.currency);
    const message = row.providerSubscriptionCode
      ? `Your ${row.plan.name} subscription renews automatically on ${when} (${amount}).`
      : `Your ${row.plan.name} access is paid through ${when}. Renew manually to keep it going.`;

    await createNotification({
      userId: row.userId,
      type: "SUBSCRIPTION_UPDATE",
      title: RENEWAL_REMINDER_TITLE,
      message,
      actionUrl: RENEWAL_ACTION_URL,
    });
    created += 1;

    if (row.user.preferences?.notifyEmail) {
      const result = await sendEmail({
        to: row.user.email,
        subject: `${row.plan.name} ${row.providerSubscriptionCode ? "renews soon" : "ends soon"}`,
        text: `${row.user.name ? `Hi ${row.user.name},\n\n` : ""}${message}\n\nManage billing in your dashboard.`,
      }).catch(() => null);
      if (result?.delivered) emailed += 1;
    }
  }

  if (created > 0) log.info("renewal reminders created", { created, emailed, skipped });
  return { created, emailed, skipped };
}
