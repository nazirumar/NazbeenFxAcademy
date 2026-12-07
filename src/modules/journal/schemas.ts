import { z } from "zod";

/**
 * Zod schemas for every Phase 07 write path. Ownership is NEVER part of the
 * client input — the server always scopes queries by the session user.
 */

export const journalAccountsSchema = z.object({
  name: z.string().trim().min(2).max(60),
  brokerName: z.string().trim().max(60).optional().or(z.literal("")),
  accountType: z.enum(["DEMO", "LIVE"]),
  baseCurrency: z.enum(["USD", "NGN", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "ZAR", "KES", "GHS"]),
  /** Major units as a decimal string; stored as BigInt minor units. */
  initialBalance: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a valid amount like 1000 or 1000.50"),
  startingDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});
export type JournalAccountInput = z.infer<typeof journalAccountsSchema>;

export const strategySchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  approach: z.string().trim().max(200).optional().or(z.literal("")),
  instruments: z.array(z.string().trim().min(3).max(16)).max(20).default([]),
  sessions: z.array(z.string().trim().min(2).max(24)).max(8).default([]),
  timeframes: z.array(z.string().trim().min(1).max(12)).max(8).default([]),
  riskRules: z.string().trim().max(2000).optional().or(z.literal("")),
  entryCriteria: z.string().trim().max(2000).optional().or(z.literal("")),
  exitCriteria: z.string().trim().max(2000).optional().or(z.literal("")),
});
export type StrategyInput = z.infer<typeof strategySchema>;

export const setupSchema = z.object({
  name: z.string().trim().min(2).max(60),
  strategyId: z.string().trim().max(40).optional().or(z.literal("")),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const tradeFormSchema = z
  .object({
    accountId: z.string().trim().max(40).optional().or(z.literal("")),
    symbol: z.string().trim().min(3).max(16),
    instrumentCategory: z.enum(["FX_MAJOR", "FX_MINOR", "JPY_QUOTE", "METAL", "INDEX", "CRYPTO", "COMMODITY", "CUSTOM"]),
    direction: z.enum(["BUY", "SELL"]),
    status: z.enum(["OPEN", "CLOSED", "CANCELLED"]),
    strategyId: z.string().trim().max(40).optional().or(z.literal("")),
    setupId: z.string().trim().max(40).optional().or(z.literal("")),
    tags: z.string().trim().max(200).optional().or(z.literal("")),

    entryPrice: z.string().trim().regex(/^\d*\.?\d+$/, "Enter a positive entry price"),
    exitPrice: z.string().trim().optional().or(z.literal("")),
    stopLossPrice: z.string().trim().optional().or(z.literal("")),
    takeProfitPrice: z.string().trim().optional().or(z.literal("")),

    lotSize: z.string().trim().optional().or(z.literal("")),
    contractSize: z.string().trim().optional().or(z.literal("")),
    pipSize: z.string().trim().optional().or(z.literal("")),

    accountCurrency: z.enum(["USD", "NGN", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "ZAR", "KES", "GHS"]),
    /** Quote→account conversion rate for calculated results (user-supplied). */
    conversionRate: z.string().trim().optional().or(z.literal("")),

    plannedRisk: z.string().trim().optional().or(z.literal("")),
    plannedRiskPercent: z.string().trim().optional().or(z.literal("")),

    /** MANUAL result entry (account-currency major units, may be negative). */
    manualNetResult: z.string().trim().optional().or(z.literal("")),
    manualGrossResult: z.string().trim().optional().or(z.literal("")),

    commission: z.string().trim().optional().or(z.literal("")),
    swap: z.string().trim().optional().or(z.literal("")),
    fees: z.string().trim().optional().or(z.literal("")),

    openAt: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Enter the open date and time"),
    closeAt: z.string().trim().optional().or(z.literal("")),

    entryTimeframe: z.string().trim().max(12).optional().or(z.literal("")),
    higherTimeframe: z.string().trim().max(12).optional().or(z.literal("")),
    session: z.string().trim().max(24).optional().or(z.literal("")),

    entryReasoning: z.string().trim().max(4000).optional().or(z.literal("")),
    exitReasoning: z.string().trim().max(4000).optional().or(z.literal("")),
    managementNotes: z.string().trim().max(4000).optional().or(z.literal("")),
    emotionsBefore: z.string().trim().max(500).optional().or(z.literal("")),
    emotionsDuring: z.string().trim().max(500).optional().or(z.literal("")),
    emotionsAfter: z.string().trim().max(500).optional().or(z.literal("")),
    disciplineRating: z.string().trim().optional().or(z.literal("")),
    lessonsLearned: z.string().trim().max(4000).optional().or(z.literal("")),

    /** Mistake labels (snapshotted into TradeMistakeLog). */
    mistakes: z.array(z.string().trim().min(2).max(60)).max(10).default([]),
  })
  .superRefine((value, ctx) => {
    if (value.status === "CLOSED") {
      if (!value.closeAt) {
        ctx.addIssue({ code: "custom", path: ["closeAt"], message: "A closed trade requires a close date and time." });
      }
      if (!value.exitPrice && !value.manualNetResult) {
        ctx.addIssue({
          code: "custom",
          path: ["exitPrice"],
          message: "A closed trade requires an exit price or a manually entered net result.",
        });
      }
    }
    if (value.status !== "CLOSED" && value.closeAt) {
      ctx.addIssue({ code: "custom", path: ["closeAt"], message: "Only closed trades carry a close date and time." });
    }
    if (value.status === "OPEN" && value.exitPrice) {
      ctx.addIssue({
        code: "custom",
        path: ["exitPrice"],
        message: "An open trade cannot have an exit price — record it when closing the trade.",
      });
    }
    if (value.manualNetResult && value.manualGrossResult) {
      ctx.addIssue({
        code: "custom",
        path: ["manualNetResult"],
        message: "Provide either a manual net result or a manual gross result — not both.",
      });
    }
  });
export type TradeFormInput = z.infer<typeof tradeFormSchema>;

export const mistakeSchema = z.object({
  label: z.string().trim().min(2).max(60),
});

export const tradingRuleSchema = z
  .object({
    ruleType: z.enum([
      "MAX_RISK_PER_TRADE",
      "MAX_TRADES_PER_DAY",
      "PREFERRED_SESSIONS",
      "REQUIRED_ENTRY_CONFIRMATION",
      "MIN_RISK_REWARD",
      "DAILY_LOSS_LIMIT",
    ]),
    value: z.string().trim().min(1).max(200),
  })
  .superRefine((rule, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", path: ["value"], message });

    if (rule.ruleType === "MAX_RISK_PER_TRADE" || rule.ruleType === "MIN_RISK_REWARD" || rule.ruleType === "DAILY_LOSS_LIMIT") {
      const value = Number(rule.value);
      if (!Number.isFinite(value) || value <= 0) {
        issue("Enter a positive number.");
        return;
      }
      if (rule.ruleType === "MAX_RISK_PER_TRADE" && value > 100) {
        issue("Risk per trade cannot exceed 100% of the account balance.");
      }
      return;
    }

    if (rule.ruleType === "MAX_TRADES_PER_DAY") {
      const value = Number(rule.value);
      if (!Number.isInteger(value) || value <= 0) {
        issue("Enter a whole number of trades greater than zero.");
      }
      return;
    }

    if (rule.ruleType === "PREFERRED_SESSIONS") {
      const valid = new Set(["SYDNEY", "TOKYO", "LONDON", "NEW_YORK", "OVERLAP_LDNY", "OVERLAP_TKY_SYD"]);
      const sessions = rule.value.split(",").map((session) => session.trim().toUpperCase()).filter(Boolean);
      if (sessions.length === 0 || sessions.some((session) => !valid.has(session))) {
        issue("Use comma-separated sessions: SYDNEY, TOKYO, LONDON, NEW_YORK or an overlap.");
      }
    }
  });

export const reviewSchema = z
  .object({
    periodType: z.enum(["WEEKLY", "MONTHLY"]),
    accountId: z.string().trim().max(40).optional().or(z.literal("")),
    periodStart: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
    tradesReviewed: z.string().trim().regex(/^\d+$/).optional().or(z.literal("")),
    bestDecisions: z.string().trim().max(4000).optional().or(z.literal("")),
    poorDecisions: z.string().trim().max(4000).optional().or(z.literal("")),
    repeatedMistakes: z.string().trim().max(4000).optional().or(z.literal("")),
    lessonsLearned: z.string().trim().max(4000).optional().or(z.literal("")),
    strategyObservations: z.string().trim().max(4000).optional().or(z.literal("")),
    improvementGoals: z.string().trim().max(4000).optional().or(z.literal("")),
  })
  .transform((value) => {
    // WEEKLY: periodStart + 6 days; MONTHLY: the last day of the month.
    const start = new Date(`${value.periodStart}T00:00:00Z`);
    const end =
      value.periodType === "WEEKLY"
        ? new Date(start.getTime() + 6 * 86_400_000)
        : new Date(Date.UTC(Number(value.periodStart.slice(0, 4)), Number(value.periodStart.slice(5, 7)), 0));
    return { ...value, periodEndDate: end, periodStartDate: start };
  });

export const preferencesSchema = z.object({
  timezone: z.string().trim().min(1).max(60),
  defaultAccountId: z.string().trim().max(40).optional().or(z.literal("")),
  defaultRiskPercent: z.string().trim().regex(/^\d*\.?\d+$/).optional().or(z.literal("")),
  defaultSession: z.string().trim().max(24).optional().or(z.literal("")),
  defaultEntryTimeframe: z.string().trim().max(12).optional().or(z.literal("")),
});
