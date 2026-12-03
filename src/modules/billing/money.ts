/**
 * Money & plan helpers. All money is stored as integer minor units (kobo for
 * NGN) — floats never touch storage. Formatting is display-only.
 */

export const CURRENCY_DEFAULT = "NGN";

export interface EffectivePrice {
  amountMinor: number;
  usingPromo: boolean;
}

/** The price that actually applies right now (promo window aware). */
export function effectivePrice(plan: {
  amountMinor: number;
  currency: string;
  promoAmountMinor: number | null;
  promoStartsAt: Date | null;
  promoEndsAt: Date | null;
}): EffectivePrice {
  if (
    plan.promoAmountMinor !== null &&
    plan.promoAmountMinor < plan.amountMinor &&
    withinWindow(plan.promoStartsAt, plan.promoEndsAt)
  ) {
    return { amountMinor: plan.promoAmountMinor, usingPromo: true };
  }
  return { amountMinor: plan.amountMinor, usingPromo: false };
}

function withinWindow(startsAt: Date | null, endsAt: Date | null): boolean {
  const now = Date.now();
  return (startsAt === null || startsAt.getTime() <= now) && (endsAt === null || endsAt.getTime() >= now);
}

/** Display formatting only (e.g. ₦12,500). */
export function formatMinor(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  const formatted = new Intl.NumberFormat("en-NG", {
    minimumFractionDigits: major % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
  const symbols: Record<string, string> = { NGN: "₦", USD: "$", GHS: "GH₵", ZAR: "R" };
  return `${symbols[currency] ?? `${currency} `}${formatted}`;
}

/** Parses a user-entered MAJOR-unit string (e.g. "12500" or "12500.50") into minor units. */
export function parseMajorToMinor(input: string): number | null {
  const trimmed = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  const fracPadded = (frac + "00").slice(0, 2);
  const minor = Number(whole) * 100 + Number(fracPadded || "0");
  return minor >= 0 ? minor : null;
}

export interface IntervalDurations {
  periodDays: number;
  providerInterval: "monthly" | "quarterly" | "annually" | null;
}

/**
 * Maps our billing intervals to (a) a renewal period and (b) the provider's
 * plan interval (Paystack documented values: monthly | quarterly | annually;
 * ONE_TIME is not a provider plan).
 */
export function intervalDetails(interval: string): IntervalDurations {
  switch (interval) {
    case "MONTHLY":
      return { periodDays: 30, providerInterval: "monthly" };
    case "QUARTERLY":
      return { periodDays: 90, providerInterval: "quarterly" };
    case "YEARLY":
      return { periodDays: 365, providerInterval: "annually" };
    case "ONE_TIME":
      return { periodDays: 0, providerInterval: null };
    default:
      return { periodDays: 0, providerInterval: null };
  }
}

export function addPeriod(from: Date, interval: string): Date {
  const { periodDays } = intervalDetails(interval);
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() + periodDays);
  return d;
}

/** Payment reference: NA-P-<timestamp base36>-<random>, URL-safe and unique. */
export function generatePaymentReference(): string {
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `NA-P-${time}-${rand}`;
}
