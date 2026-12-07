import { z } from "zod";

/**
 * Currency convenience list.
 *
 * These codes are SUGGESTIONS for data-lists only. The platform accepts any
 * ISO-shaped three-letter code, so a student can journal an account or pair in
 * a currency that is not listed here. Amounts are never converted by guesswork:
 * an exchange rate is always supplied by the user.
 */
export const COMMON_CURRENCY_CODES = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CHF",
  "CAD",
  "AUD",
  "NZD",
  "NGN",
  "ZAR",
  "KES",
  "GHS",
  "TRY",
  "MXN",
  "BRL",
  "INR",
  "CNH",
  "HKD",
  "SGD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "AED",
  "SAR",
] as const;

/** Uppercases and keeps at most three A–Z characters (safe for input fields). */
export function normalizeCurrencyCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
}

/**
 * Any three-letter currency code — not a fixed allow-list. Students trade
 * accounts in currencies the platform has never heard of, so the code is
 * normalised (trimmed/uppercased) and shape-checked only.
 */
export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code, like USD, EUR or NGN.");

export type CurrencyCode = z.infer<typeof currencyCodeSchema>;
