import { z } from "zod";

/**
 * Central instrument specification registry.
 *
 * IMPORTANT — REFERENCE ASSUMPTIONS, NOT BROKER SPECS: the values below are
 * widely-used educational reference conventions (contract size, pip/tick
 * size, precision). Real broker specifications vary per broker, account type
 * and instrument. Every UI that uses this registry must label the values as
 * configurable reference assumptions. Specs are plain data — no market
 * prices, no exchange rates, nothing invented.
 */

export const INSTRUMENT_CATEGORIES = ["FX_MAJOR", "FX_MINOR", "JPY_QUOTE", "METAL", "CUSTOM"] as const;
export type InstrumentCategory = (typeof INSTRUMENT_CATEGORIES)[number];

export interface InstrumentSpec {
  symbol: string;
  category: InstrumentCategory;
  baseCurrency: string;
  quoteCurrency: string;
  /** Units of the base currency in one standard lot. */
  contractSize: number;
  /** The price movement counted as a "pip" for this instrument. */
  pipSize: number;
  /** Smallest tradable price increment. */
  tickSize: number;
  displayPrecision: number;
  /** Educational note shown wherever the spec is used. */
  note: string;
}

const FX_NOTE =
  "Reference convention: 1 standard lot = 100,000 units, 1 pip = 0.0001. Confirm your broker's contract specifications.";
const JPY_NOTE =
  "Reference convention: JPY-quoted pairs use 1 pip = 0.01 (the second decimal) because JPY quotes use fewer decimals.";
const GOLD_NOTE =
  "Reference convention for XAUUSD: 1 lot = 100 oz, 1 pip = 0.10 with 0.01 ticks. Gold conventions differ between brokers — always confirm the contract specification.";

function fx(symbol: string, base: string, quote: string): InstrumentSpec {
  return {
    symbol,
    category: quote === "JPY" ? "JPY_QUOTE" : base === "USD" || quote === "USD" ? "FX_MAJOR" : "FX_MINOR",
    baseCurrency: base,
    quoteCurrency: quote,
    contractSize: 100_000,
    pipSize: quote === "JPY" ? 0.01 : 0.0001,
    tickSize: quote === "JPY" ? 0.001 : 0.00001,
    displayPrecision: quote === "JPY" ? 3 : 5,
    note: quote === "JPY" ? JPY_NOTE : FX_NOTE,
  };
}

export const INSTRUMENT_SPECS: readonly InstrumentSpec[] = [
  fx("EURUSD", "EUR", "USD"),
  fx("GBPUSD", "GBP", "USD"),
  fx("AUDUSD", "AUD", "USD"),
  fx("NZDUSD", "NZD", "USD"),
  fx("USDJPY", "USD", "JPY"),
  fx("USDCHF", "USD", "CHF"),
  fx("USDCAD", "USD", "CAD"),
  {
    symbol: "XAUUSD",
    category: "METAL",
    baseCurrency: "XAU",
    quoteCurrency: "USD",
    contractSize: 100,
    pipSize: 0.1,
    tickSize: 0.01,
    displayPrecision: 2,
    note: GOLD_NOTE,
  },
];

/** Custom instruments are not registered — they are supplied per calculation. */
export const CUSTOM_SYMBOL = "CUSTOM";

/** Uppercases a symbol and keeps its meaningful characters (A–Z, 0–9). */
export function normalizeInstrumentSymbol(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

/**
 * Derives base/quote currencies from a six-letter pair code (e.g. EURTRY →
 * EUR/TRY). Returns null for instruments that do not follow that convention.
 */
export function derivePairCurrencies(symbol: string): { base: string; quote: string } | null {
  const code = normalizeInstrumentSymbol(symbol);
  if (code === CUSTOM_SYMBOL || !/^[A-Z]{6}$/.test(code)) return null;
  return { base: code.slice(0, 3), quote: code.slice(3) };
}

/** Quote currency for conversion copy: registry value, then pair convention. */
export function quoteCurrencyFromSymbol(symbol: string): string {
  const spec = getInstrumentSpec(symbol);
  if (spec) return spec.quoteCurrency;
  return derivePairCurrencies(symbol)?.quote ?? "";
}

export function getInstrumentSpec(symbol: string): InstrumentSpec | null {
  return INSTRUMENT_SPECS.find((spec) => spec.symbol === symbol.toUpperCase()) ?? null;
}


/**
 * Resolves the effective spec for a calculation: registered instruments use
 * the registry values, user-supplied overrides win, and CUSTOM requires
 * explicit contract size + pip size.
 */
export function resolveSpec(input: {
  symbol: string;
  contractSize?: number | null;
  pipSize?: number | null;
  tickSize?: number | null;
}): { ok: true; spec: InstrumentSpec } | { ok: false; error: string } {
  const symbol = input.symbol.toUpperCase();
  if (symbol === CUSTOM_SYMBOL) {
    if (!input.contractSize || input.contractSize <= 0) {
      return { ok: false, error: "Custom instruments require a positive contract size." };
    }
    if (!input.pipSize || input.pipSize <= 0) {
      return { ok: false, error: "Custom instruments require a positive pip size." };
    }
    return {
      ok: true,
      spec: {
        symbol,
        category: "CUSTOM",
        baseCurrency: "",
        quoteCurrency: "",
        contractSize: input.contractSize,
        pipSize: input.pipSize,
        tickSize: input.tickSize && input.tickSize > 0 ? input.tickSize : input.pipSize / 10,
        displayPrecision: 5,
        note: "Custom instrument — all values supplied by you. Validate them against your broker's specification.",
      },
    };
  }
  const spec = getInstrumentSpec(symbol);
  if (!spec) {
    // Any other pair can be journaled as long as the student supplies the
    // contract specification — the platform never invents broker specs.
    const pair = derivePairCurrencies(symbol);
    if (input.contractSize && input.contractSize > 0 && input.pipSize && input.pipSize > 0) {
      return {
        ok: true,
        spec: {
          symbol,
          category: "CUSTOM",
          baseCurrency: pair?.base ?? "",
          quoteCurrency: pair?.quote ?? "",
          contractSize: input.contractSize,
          pipSize: input.pipSize,
          tickSize: input.tickSize && input.tickSize > 0 ? input.tickSize : input.pipSize / 10,
          displayPrecision: pair?.quote === "JPY" ? 3 : 5,
          note: "Custom pair — contract size and pip size supplied by you. Validate them against your broker's specification.",
        },
      };
    }
    return {
      ok: false,
      error: `Unknown instrument “${symbol}”. Type a supported pair, or enter its contract size and pip size to treat it as a custom pair.`,
    };
  }
  return {
    ok: true,
    spec: {
      ...spec,
      contractSize: input.contractSize && input.contractSize > 0 ? input.contractSize : spec.contractSize,
      pipSize: input.pipSize && input.pipSize > 0 ? input.pipSize : spec.pipSize,
      tickSize: input.tickSize && input.tickSize > 0 ? input.tickSize : spec.tickSize,
    },
  };
}

// ---------------------------------------------------------------------------
// Shared calculation schemas (zod)
// ---------------------------------------------------------------------------

export const tradeDirectionSchema = z.enum(["BUY", "SELL"]);

export const specOverridesSchema = z
  .object({
    contractSize: z.coerce.number().positive().max(100_000_000).optional(),
    pipSize: z.coerce.number().positive().max(10).optional(),
    tickSize: z.coerce.number().positive().max(10).optional(),
  })
  .refine(
    (value) => {
      if (value.tickSize !== undefined && value.pipSize !== undefined && value.tickSize > value.pipSize) {
        return false;
      }
      return true;
    },
    { message: "Tick size cannot be larger than pip size." },
  );

/** Conversion rates are user-supplied (never invented by the app). */
export const conversionRatesSchema = z.record(z.string().length(3), z.coerce.number().positive().max(10_000));

export type TradeDirection = z.infer<typeof tradeDirectionSchema>;
export type SpecOverrides = z.infer<typeof specOverridesSchema>;
/** quoteCurrency (or arbitrary code) → account currency rate. */
export type ConversionRates = Record<string, number>;
