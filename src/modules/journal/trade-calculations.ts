import { Decimal } from "decimal.js";
import { z } from "zod";
import { resolveSpec } from "@/modules/tools/instruments";

/**
 * Trade calculation engine (Phase 07) — decimal-safe financial arithmetic.
 *
 * Money is carried as integer minor units (BigInt) in an explicit currency;
 * prices as decimal strings. All arithmetic runs through decimal.js — raw
 * JavaScript floats are never used for authoritative amounts. Quote→account
 * conversion uses ONLY user-supplied rates (the journal never invents FX
 * rates). Manual results entered by the user are recorded with
 * `pnlMethod: MANUAL_ENTRY` and are never overwritten by the engine.
 */

export const CURRENCY_DECIMALS: Record<string, number> = {
  USD: 2, EUR: 2, GBP: 2, NGN: 2, ZAR: 2, KES: 2, GHS: 2, CAD: 2, AUD: 2, CHF: 2,
  // Zero-decimal currencies (ISO 4217 minor unit 0).
  JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, PYG: 0, RWF: 0, UGX: 0, XAF: 0, XOF: 0, XPF: 0,
  // Three-decimal currencies (ISO 4217 minor unit 3).
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
};

export function currencyDecimals(currency: string): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;
}

/** Major-unit decimal amount → integer minor units (ROUND_HALF_UP). */
export function toMinorUnits(amount: string | number | Decimal, currency: string): bigint {
  const decimals = currencyDecimals(currency);
  const factor = new Decimal(10).pow(decimals);
  return BigInt(new Decimal(amount).mul(factor).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0));
}

/** Integer minor units → Decimal in major units. */
export function fromMinorUnits(minor: bigint, currency: string): Decimal {
  return new Decimal(minor.toString()).div(new Decimal(10).pow(currencyDecimals(currency)));
}

export function formatMinor(minor: bigint | null, currency: string): string {
  if (minor === null) return "—";
  return fromMinorUnits(minor, currency).toFixed(currencyDecimals(currency));
}

// ---------------------------------------------------------------------------
// Result computation
// ---------------------------------------------------------------------------

export const tradeCalculationInputSchema = z
  .object({
    symbol: z.string().trim().min(3).max(16),
    instrumentCategory: z.enum(["FX_MAJOR", "FX_MINOR", "JPY_QUOTE", "METAL", "INDEX", "CRYPTO", "COMMODITY", "CUSTOM"]),
    direction: z.enum(["BUY", "SELL"]),
    accountCurrency: z.string().trim().length(3),
    entryPrice: z.union([z.string(), z.number()]),
    exitPrice: z.union([z.string(), z.number()]).optional(),
    lotSize: z.union([z.string(), z.number()]).optional(),
    contractSize: z.union([z.string(), z.number()]).optional(),
    pipSize: z.union([z.string(), z.number()]).optional(),
    /** Quote→account conversion rate (1 quote = ? account). Optional when quote == account. */
    conversionRate: z.union([z.string(), z.number()]).optional(),
    /** Costs in ACCOUNT-currency minor units (may be negative for credits). */
    commissionMinor: z.bigint().optional(),
    swapMinor: z.bigint().optional(),
    feesMinor: z.bigint().optional(),
    /** Planned monetary risk, account-currency minor units. */
    plannedRiskMinor: z.bigint().optional(),
    /** User-supplied net result (minor units) — recorded as MANUAL_ENTRY. */
    manualNetPnlMinor: z.bigint().optional(),
    grossPnlMinorManual: z.bigint().optional(),
  })
  .superRefine((value, ctx) => {
    const entry = Number(value.entryPrice);
    if (!Number.isFinite(entry) || entry <= 0) {
      ctx.addIssue({ code: "custom", path: ["entryPrice"], message: "A positive entry price is required." });
    }
    if (value.exitPrice !== undefined) {
      const exit = Number(value.exitPrice);
      if (!Number.isFinite(exit) || exit <= 0) {
        ctx.addIssue({ code: "custom", path: ["exitPrice"], message: "The exit price must be a positive number." });
      }
    }
    if (value.manualNetPnlMinor !== undefined && value.grossPnlMinorManual !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["manualNetPnlMinor"],
        message: "Provide either a manual net result or a manual gross result — not both.",
      });
    }
    if (value.lotSize !== undefined && Number(value.lotSize) <= 0) {
      ctx.addIssue({ code: "custom", path: ["lotSize"], message: "Lot size must be positive when provided." });
    }
    if (value.conversionRate !== undefined && Number(value.conversionRate) <= 0) {
      ctx.addIssue({ code: "custom", path: ["conversionRate"], message: "The conversion rate must be positive." });
    }
  });

export type TradeCalculationInput = z.infer<typeof tradeCalculationInputSchema>;

export interface TradeCalculationResult {
  /** Units of the base/underlying instrument (lotSize × contractSize). */
  positionUnits: bigint | null;
  /** |exit − entry| in pips (null without an exit or pip size). */
  pipMovement: string | null;
  priceMovement: string | null;
  /** Signed price move in the profit direction (BUY: exit − entry). */
  signedPriceMove: string | null;
  /** Gross P&L in account-currency minor units. */
  grossPnlMinor: bigint | null;
  totalCostsMinor: bigint;
  /** Net = gross − costs, or the user's manual value. */
  netPnlMinor: bigint | null;
  pnlMethod: "JOURNAL_CALCULATED" | "MANUAL_ENTRY";
  /** Net / planned risk (4dp decimal string); null without valid planned risk. */
  rMultiple: string | null;
  /** Realized risk: |net| for losers, planned risk otherwise (minor units). */
  realizedRiskMinor: bigint | null;
  usedConversionRate: string | null;
  assumptions: string[];
}

export type TradeCalculationOutcome =
  | { ok: true; result: TradeCalculationResult }
  | { ok: false; error: string };

const ZERO = new Decimal(0);

/**
 * Computes the authoritative financial result of a trade. When the user
 * supplied a manual result, that value is echoed back with
 * `pnlMethod: MANUAL_ENTRY` and the engine does not recompute it.
 */
export function computeTradeResult(rawInput: TradeCalculationInput): TradeCalculationOutcome {
  // Defense in depth: the zod schema also runs here so the engine alone is
  // safe regardless of the caller.
  const parsed = tradeCalculationInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid trade input." };
  }
  const input = parsed.data;
  const specCheck = resolveSpec({
    symbol: input.symbol,
    contractSize: input.contractSize !== undefined ? Number(input.contractSize) : null,
    pipSize: input.pipSize !== undefined ? Number(input.pipSize) : null,
  });
  if (!specCheck.ok) return { ok: false, error: specCheck.error };
  const spec = specCheck.spec;

  const entry = new Decimal(String(input.entryPrice));
  const exit = input.exitPrice !== undefined ? new Decimal(String(input.exitPrice)) : null;

  // Position units require a lot size (contract size comes from the spec).
  let positionUnits: bigint | null = null;
  let units = ZERO;
  if (input.lotSize !== undefined) {
    units = new Decimal(String(input.lotSize)).mul(String(spec.contractSize));
    if (units.lte(0)) return { ok: false, error: "Position units resolved to zero — check the lot size." };
    positionUnits = BigInt(units.toDecimalPlaces(0, Decimal.ROUND_DOWN).toFixed(0));
  }

  // Price movement + pip movement.
  let signedPriceMove: Decimal | null = null;
  let pipMovement: Decimal | null = null;
  if (exit !== null) {
    signedPriceMove = input.direction === "BUY" ? exit.minus(entry) : entry.minus(exit);
    pipMovement = signedPriceMove.div(String(spec.pipSize)).abs();
  }

  // Currency conversion: quote → account. Rate of 1 when they match;
  // otherwise a user-supplied positive rate is REQUIRED (never invented).
  const accountCurrency = input.accountCurrency.toUpperCase();
  let rate: Decimal;
  let usedRate: string | null = null;
  if (spec.quoteCurrency && spec.quoteCurrency.toUpperCase() === accountCurrency) {
    rate = new Decimal(1);
  } else if (input.conversionRate !== undefined) {
    rate = new Decimal(String(input.conversionRate));
    usedRate = rate.toString();
  } else if (input.manualNetPnlMinor !== undefined || input.grossPnlMinorManual !== undefined || units.isZero()) {
    // Manual results are already in the account currency — no rate needed.
    rate = new Decimal(1);
  } else {
    return {
      ok: false,
      error: `A ${spec.quoteCurrency}→${accountCurrency} conversion rate is required to compute the result in ${accountCurrency}. Enter your broker's or a published rate, or record the net result manually.`,
    };
  }

  // Costs (account-currency minor units).
  const totalCostsMinor =
    (input.commissionMinor ?? 0n) + (input.swapMinor ?? 0n) + (input.feesMinor ?? 0n);

  let grossPnlMinor: bigint | null = null;
  let netPnlMinor: bigint | null = null;
  let pnlMethod: "JOURNAL_CALCULATED" | "MANUAL_ENTRY" = "JOURNAL_CALCULATED";

  if (input.manualNetPnlMinor !== undefined) {
    // Manual net result: authoritative, engine does not recompute.
    pnlMethod = "MANUAL_ENTRY";
    netPnlMinor = input.manualNetPnlMinor;
  } else if (input.grossPnlMinorManual !== undefined) {
    // Manual gross + engine-computed costs.
    pnlMethod = "MANUAL_ENTRY";
    grossPnlMinor = input.grossPnlMinorManual;
    netPnlMinor = grossPnlMinor - totalCostsMinor;
  } else if (exit !== null && !units.isZero()) {
    // Fully calculated: gross quote P&L → account currency → minor units.
    const grossQuote = signedPriceMove!.mul(units);
    const grossAccount = grossQuote.mul(rate);
    const costsAccount = fromMinorUnits(totalCostsMinor, accountCurrency);
    const netAccount = grossAccount.minus(costsAccount);
    grossPnlMinor = toMinorUnits(grossAccount, accountCurrency);
    netPnlMinor = toMinorUnits(netAccount, accountCurrency);
  } else if (totalCostsMinor !== 0n && exit !== null) {
    // Exit present but no size: costs only; net is unknown — surface as null
    // with an assumption note rather than inventing a size.
    netPnlMinor = null;
  }

  // R-multiple: net / planned risk — only when planned risk is valid.
  let rMultiple: string | null = null;
  if (
    netPnlMinor !== null &&
    input.plannedRiskMinor !== undefined &&
    input.plannedRiskMinor > 0n
  ) {
    rMultiple = new Decimal(netPnlMinor.toString())
      .div(input.plannedRiskMinor.toString())
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      .toFixed(4);
  }

  // Realized risk: |net| for losses; planned risk for wins/break-even.
  let realizedRiskMinor: bigint | null = null;
  if (netPnlMinor !== null) {
    realizedRiskMinor = netPnlMinor < 0n
      ? BigInt((-netPnlMinor).toString())
      : (input.plannedRiskMinor ?? null);
  }

  const assumptions: string[] = [
    spec.note,
    "All amounts use decimal-safe arithmetic and are stored in the account currency's minor units.",
  ];
  if (pnlMethod === "MANUAL_ENTRY") {
    assumptions.push("Result recorded from your manual entry — the journal keeps your number and marks it as manually entered.");
  } else if (exit !== null && !units.isZero()) {
    assumptions.push("Gross P&L = signed price move × units in the quote currency, converted with the rate you supplied.");
  }
  if (usedRate !== null) {
    assumptions.push(`Quote→account conversion used your rate: 1 ${spec.quoteCurrency || "quote"} = ${usedRate} ${accountCurrency}.`);
  }

  return {
    ok: true,
    result: {
      positionUnits,
      pipMovement: pipMovement !== null ? pipMovement.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1) : null,
      priceMovement:
        signedPriceMove !== null
          ? signedPriceMove.toDecimalPlaces(spec.displayPrecision, Decimal.ROUND_HALF_UP).toString()
          : null,
      signedPriceMove: signedPriceMove !== null ? signedPriceMove.toString() : null,
      grossPnlMinor,
      totalCostsMinor,
      netPnlMinor,
      pnlMethod,
      rMultiple,
      realizedRiskMinor,
      usedConversionRate: usedRate,
      assumptions,
    },
  };
}

// ---------------------------------------------------------------------------
// Lifecycle transitions
// ---------------------------------------------------------------------------

export type TradeStatus = "OPEN" | "CLOSED" | "CANCELLED";

/**
 * Allowed status transitions. CLOSED→OPEN and CANCELLED→OPEN permit
 * corrections; CLOSED→CLOSED is an edit of an already-closed trade.
 */
const ALLOWED_TRANSITIONS: Record<TradeStatus, TradeStatus[]> = {
  OPEN: ["CLOSED", "CANCELLED"],
  CLOSED: ["OPEN", "CLOSED"],
  CANCELLED: ["OPEN"],
};

export function canTransition(from: TradeStatus, to: TradeStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Validates the consistency of a CLOSED trade: a close time and an exit
 * price (or a manual net result) must exist, and the close must not precede
 * the open. Opening a trade never assumes closure from an exit price alone.
 */
export function validateCloseConsistency(input: {
  status: TradeStatus;
  openAt: Date;
  closeAt?: Date | null;
  exitPrice?: string | number | null;
  manualNetPnlMinor?: bigint | null;
}): { ok: true } | { ok: false; error: string } {
  if (input.status !== "CLOSED") {
    // An exit price alone never flips a trade to closed.
    return { ok: true };
  }
  if (!input.closeAt) {
    return { ok: false, error: "A closed trade requires a close date and time." };
  }
  if (input.closeAt.getTime() < input.openAt.getTime()) {
    return { ok: false, error: "The close time cannot be before the open time." };
  }
  if ((input.exitPrice === undefined || input.exitPrice === null) && (input.manualNetPnlMinor === undefined || input.manualNetPnlMinor === null)) {
    return {
      ok: false,
      error: "A closed trade requires an exit price or a manually entered net result.",
    };
  }
  return { ok: true };
}
