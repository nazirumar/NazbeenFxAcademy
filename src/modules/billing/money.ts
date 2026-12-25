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
  return (
    (startsAt === null || startsAt.getTime() <= now) && (endsAt === null || endsAt.getTime() >= now)
  );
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
      // One-time purchases grant access for a fixed access window (documented).
      // They do not create provider renewal plans.
      return { periodDays: 365, providerInterval: null };
    default:
      return { periodDays: 0, providerInterval: null };
  }
}

export interface PlanPriceComparison {
  slug: string;
  interval: string;
  /** The price that applies right now (promo aware). */
  priceMinor: number;
  currency: string;
  /** Entitlement feature keys — used to prove two plans are the same product. */
  featureKeys: string[];
}

export interface YearlySavings {
  /** 12 × the matching monthly plan's current price. */
  monthlyEquivalentMinor: number;
  savingMinor: number;
  savingPercent: number;
}

/**
 * Savings of a YEARLY plan against paying its MONTHLY equivalent for a year.
 *
 * The comparison is only made when both plans are in the same currency and
 * carry exactly the same entitlement features, so we never advertise a
 * "discount" between different products. Returns null when there is no
 * matching monthly plan or it is not actually cheaper.
 */
export function yearlySavings(
  yearly: PlanPriceComparison,
  plans: readonly PlanPriceComparison[],
): YearlySavings | null {
  if (yearly.interval !== "YEARLY" || yearly.priceMinor <= 0) return null;
  const signature = [...yearly.featureKeys].sort().join("|");
  const monthly = plans.find(
    (candidate) =>
      candidate.interval === "MONTHLY" &&
      candidate.currency === yearly.currency &&
      candidate.priceMinor > 0 &&
      [...candidate.featureKeys].sort().join("|") === signature,
  );
  if (!monthly) return null;

  const monthlyEquivalentMinor = monthly.priceMinor * 12;
  const savingMinor = monthlyEquivalentMinor - yearly.priceMinor;
  if (savingMinor <= 0) return null;

  return {
    monthlyEquivalentMinor,
    savingMinor,
    savingPercent: Math.round((savingMinor / monthlyEquivalentMinor) * 100),
  };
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
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `NA-P-${time}-${rand}`;
}
