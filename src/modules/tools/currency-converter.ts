import { z } from "zod";
import { currencyCodeSchema } from "@/config/currencies";
import { roundTo } from "@/modules/tools/position-size";

/**
 * Currency converter. Rates are ALWAYS user-supplied (manual). The tool never
 * fetches or invents exchange rates. This keeps results honest and auditable.
 */
export const currencyConverterInputSchema = z.object({
  amount: z.coerce.number().positive().max(1_000_000_000_000),
  fromCurrency: currencyCodeSchema,
  toCurrency: currencyCodeSchema,
  /** User-supplied rate: 1 fromCurrency = rate toCurrency. */
  rate: z.coerce.number().positive().max(1_000_000_000),
});

export type CurrencyConverterInput = z.infer<typeof currencyConverterInputSchema>;

export interface CurrencyConverterResult {
  amount: number;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  convertedAmount: number;
  inverseRate: number;
  assumptions: string[];
}

export type CurrencyConverterOutcome =
  | { ok: true; result: CurrencyConverterResult }
  | { ok: false; error: string };

export function convertCurrency(input: CurrencyConverterInput): CurrencyConverterOutcome {
  const parsed = currencyConverterInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid conversion input." };
  }
  const { amount, fromCurrency, toCurrency, rate } = parsed.data;
  const convertedAmount = amount * rate;
  return {
    ok: true,
    result: {
      amount: roundTo(amount, 8),
      fromCurrency,
      toCurrency,
      rate: roundTo(rate, 10),
      convertedAmount: roundTo(convertedAmount, 8),
      inverseRate: roundTo(1 / rate, 10),
      assumptions: [
        "Conversion uses only the rate you entered. The tool does not fetch live market rates.",
        `Formula: ${amount} ${fromCurrency} × ${rate} = ${roundTo(convertedAmount, 8)} ${toCurrency} (1 ${fromCurrency} = ${rate} ${toCurrency}).`,
        "Real conversion outcomes differ by spread, fees, timing, and the venue's quoted rate.",
      ],
    },
  };
}
