import { currencyDecimals, toMinorUnits } from "@/modules/journal/trade-calculations";
import type { PersonalRule } from "@/modules/journal/reports";

/**
 * Trading risk guardrails (Phase 07 extension).
 *
 * The student's own personal rules (max risk per trade, max trades per day,
 * daily loss limit, minimum reward:risk) are turned into timely, honest
 * warnings while journaling. They are EDUCATION-ONLY preferences: nothing here
 * changes a stored trade, blocks a save, or claims to be a broker restriction.
 *
 * All evaluation is deterministic and derived from records the student actually
 * entered. A rule that cannot be evaluated (no planned risk recorded, mixed
 * currencies, no closed trades yet) reports "not tested" instead of pretending
 * the student is inside the rule.
 */

export type RiskRuleType =
  | "MAX_RISK_PER_TRADE"
  | "MAX_TRADES_PER_DAY"
  | "DAILY_LOSS_LIMIT"
  | "MIN_RISK_REWARD"
  | "PREFERRED_SESSIONS"
  | "REQUIRED_ENTRY_CONFIRMATION";

export interface StoredRiskRule {
  ruleType: string;
  value: string;
  active?: boolean;
}

export interface RiskGuardrailsConfig {
  maxRiskPerTradePercent: number | null;
  maxTradesPerDay: number | null;
  /** Daily loss limit in the account currency's MAJOR units. */
  dailyLossLimitMajor: number | null;
  /** Minimum planned reward:risk ratio (e.g. 2 for 1:2). */
  minRiskReward: number | null;
  preferredSessions: string[] | null;
  requiredEntryConfirmation: string | null;
  /** Number of recognised, valid rules actually in force. */
  configuredCount: number;
}

const VALID_SESSIONS = new Set([
  "SYDNEY",
  "TOKYO",
  "LONDON",
  "NEW_YORK",
  "OVERLAP_LDNY",
  "OVERLAP_TKY_SYD",
]);

function positiveNumber(raw: string): number | null {
  const value = Number(raw.trim());
  return Number.isFinite(value) && value > 0 ? value : null;
}

function positiveInteger(raw: string): number | null {
  const value = positiveNumber(raw);
  return value !== null && Number.isInteger(value) ? value : null;
}

/** Parses stored rules into a validated config; invalid values are ignored. */
export function parseRiskGuardrails(rules: StoredRiskRule[]): RiskGuardrailsConfig {
  const config: RiskGuardrailsConfig = {
    maxRiskPerTradePercent: null,
    maxTradesPerDay: null,
    dailyLossLimitMajor: null,
    minRiskReward: null,
    preferredSessions: null,
    requiredEntryConfirmation: null,
    configuredCount: 0,
  };

  for (const rule of rules) {
    if (rule.active === false) continue;
    switch (rule.ruleType) {
      case "MAX_RISK_PER_TRADE": {
        const value = positiveNumber(rule.value);
        if (value !== null && value <= 100) {
          config.maxRiskPerTradePercent = value;
          config.configuredCount += 1;
        }
        break;
      }
      case "MAX_TRADES_PER_DAY": {
        const value = positiveInteger(rule.value);
        if (value !== null) {
          config.maxTradesPerDay = value;
          config.configuredCount += 1;
        }
        break;
      }
      case "DAILY_LOSS_LIMIT": {
        const value = positiveNumber(rule.value);
        if (value !== null) {
          config.dailyLossLimitMajor = value;
          config.configuredCount += 1;
        }
        break;
      }
      case "MIN_RISK_REWARD": {
        const value = positiveNumber(rule.value);
        if (value !== null) {
          config.minRiskReward = value;
          config.configuredCount += 1;
        }
        break;
      }
      case "PREFERRED_SESSIONS": {
        const sessions = rule.value
          .split(",")
          .map((session) => session.trim().toUpperCase())
          .filter((session) => VALID_SESSIONS.has(session));
        if (sessions.length > 0) {
          config.preferredSessions = sessions;
          config.configuredCount += 1;
        }
        break;
      }
      case "REQUIRED_ENTRY_CONFIRMATION": {
        const value = rule.value.trim();
        if (value.length > 0) {
          config.requiredEntryConfirmation = value;
          config.configuredCount += 1;
        }
        break;
      }
      default:
        break;
    }
  }

  return config;
}

// ---------------------------------------------------------------------------
// Daily guardrails
// ---------------------------------------------------------------------------

/** Minimal trade shape needed to evaluate the daily rules. */
export interface GuardrailTradeRow {
  status: "OPEN" | "CLOSED" | "CANCELLED";
  openAt: Date;
  closeAt: Date | null;
  netPnlMinor: bigint | null;
  plannedRiskPercent: string | null;
  accountCurrency: string;
}

export type GuardrailLevel = "ok" | "warning" | "breached" | "unknown";

export interface RiskGuardrailCheck {
  id: "max-risk-per-trade" | "max-trades-per-day" | "daily-loss-limit";
  label: string;
  level: GuardrailLevel;
  detail: string;
}

export interface DailyRiskSnapshot {
  timezone: string;
  dayKey: string;
  hasRules: boolean;
  /** Non-cancelled trades opened on the local day. */
  tradesToday: number;
  /** Closed trades whose close falls on the local day. */
  closedTradesToday: number;
  /** The single account currency of today's closed trades (null when mixed or empty). */
  currency: string | null;
  netPnlTodayMinor: bigint | null;
  /** Largest planned risk % recorded on today's trades (null when none). */
  largestPlannedRiskPercent: number | null;
  checks: RiskGuardrailCheck[];
  level: "ok" | "warning" | "breached" | "unknown" | "no-rules";
}

/**
 * True when at least one rule can actually produce a numeric warning. The
 * preferred-sessions and entry-confirmation rules are tracking notes only, so
 * they never claim the student is "inside" a guardrail.
 */
export function hasEnforceableRules(config: RiskGuardrailsConfig): boolean {
  return (
    config.maxRiskPerTradePercent !== null ||
    config.maxTradesPerDay !== null ||
    config.minRiskReward !== null ||
    config.dailyLossLimitMajor !== null
  );
}

/** Local calendar day (YYYY-MM-DD) for an instant in an IANA timezone. */
export function dayKeyFor(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatMinorAmount(minor: bigint, currency: string): string {
  const decimals = currencyDecimals(currency);
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const whole = absolute / 10n ** BigInt(decimals);
  const fraction = absolute % 10n ** BigInt(decimals);
  const sign = negative ? "−" : "";
  if (decimals === 0) return `${sign}${currency} ${whole}`;
  return `${sign}${currency} ${whole}.${fraction.toString().padStart(decimals, "0")}`;
}

/**
 * Builds today's guardrail state. `rows` only needs to cover the evaluation
 * window (see `loadRiskTradeRows`), not the entire journal.
 */
export function assessDailyRisk({
  config,
  rows,
  timezone,
  now = new Date(),
}: {
  config: RiskGuardrailsConfig;
  rows: GuardrailTradeRow[];
  timezone: string;
  now?: Date;
}): DailyRiskSnapshot {
  const dayKey = dayKeyFor(now, timezone);
  const openedToday = rows.filter(
    (row) => row.status !== "CANCELLED" && dayKeyFor(row.openAt, timezone) === dayKey,
  );
  const closedToday = rows.filter(
    (row) =>
      row.status === "CLOSED" &&
      row.closeAt !== null &&
      row.netPnlMinor !== null &&
      dayKeyFor(row.closeAt, timezone) === dayKey,
  );

  const currencies = new Set(closedToday.map((row) => row.accountCurrency.toUpperCase()));
  const currency = currencies.size === 1 ? [...currencies][0]! : null;
  const netPnlTodayMinor =
    closedToday.length > 0 ? closedToday.reduce((total, row) => total + (row.netPnlMinor ?? 0n), 0n) : null;

  const plannedPercents = openedToday
    .map((row) => (row.plannedRiskPercent === null ? Number.NaN : Number(row.plannedRiskPercent)))
    .filter((value) => Number.isFinite(value) && value >= 0);
  const largestPlannedRiskPercent = plannedPercents.length > 0 ? Math.max(...plannedPercents) : null;

  const checks: RiskGuardrailCheck[] = [];
  const hasRules = hasEnforceableRules(config);
  if (config.maxRiskPerTradePercent !== null) {
    if (largestPlannedRiskPercent === null) {
      checks.push({
        id: "max-risk-per-trade",
        label: `Max ${config.maxRiskPerTradePercent}% risk per trade`,
        level: "unknown",
        detail: "No planned risk percentage recorded on today's trades yet — this rule is not tested.",
      });
    } else if (largestPlannedRiskPercent > config.maxRiskPerTradePercent) {
      checks.push({
        id: "max-risk-per-trade",
        label: `Max ${config.maxRiskPerTradePercent}% risk per trade`,
        level: "breached",
        detail: `Largest planned risk today is ${largestPlannedRiskPercent}% — above your cap.`,
      });
    } else {
      checks.push({
        id: "max-risk-per-trade",
        label: `Max ${config.maxRiskPerTradePercent}% risk per trade`,
        level: "ok",
        detail: `Largest planned risk today is ${largestPlannedRiskPercent}% (cap ${config.maxRiskPerTradePercent}%).`,
      });
    }
  }

  if (config.maxTradesPerDay !== null) {
    const limit = config.maxTradesPerDay;
    const count = openedToday.length;
    if (count > limit) {
      checks.push({
        id: "max-trades-per-day",
        label: `Max ${limit} trades per day`,
        level: "breached",
        detail: `${count} trades opened today — ${count - limit} over your limit.`,
      });
    } else if (count === limit) {
      checks.push({
        id: "max-trades-per-day",
        label: `Max ${limit} trades per day`,
        level: "warning",
        detail: `${count} of ${limit} trades opened today — you are at your limit.`,
      });
    } else {
      checks.push({
        id: "max-trades-per-day",
        label: `Max ${limit} trades per day`,
        level: "ok",
        detail: `${count} of ${limit} trades opened today.`,
      });
    }
  }

  if (config.dailyLossLimitMajor !== null) {
    if (closedToday.length === 0) {
      checks.push({
        id: "daily-loss-limit",
        label: "Daily loss limit",
        level: "unknown",
        detail: "No closed trades today yet — the daily loss limit is not tested.",
      });
    } else if (currency === null || netPnlTodayMinor === null) {
      checks.push({
        id: "daily-loss-limit",
        label: "Daily loss limit",
        level: "unknown",
        detail: "Today's closed trades span multiple currencies — the limit cannot be compared honestly.",
      });
    } else {
      const limitMinor = toMinorUnits(config.dailyLossLimitMajor, currency);
      const lossUsedMinor = netPnlTodayMinor < 0n ? -netPnlTodayMinor : 0n;
      const limitLabel = formatMinorAmount(limitMinor, currency);
      const usedLabel = formatMinorAmount(lossUsedMinor, currency);
      if (netPnlTodayMinor < -limitMinor) {
        checks.push({
          id: "daily-loss-limit",
          label: `Daily loss limit (${limitLabel})`,
          level: "breached",
          detail: `Down ${usedLabel} today — beyond your ${limitLabel} limit.`,
        });
      } else if (lossUsedMinor * 5n >= limitMinor * 4n) {
        checks.push({
          id: "daily-loss-limit",
          label: `Daily loss limit (${limitLabel})`,
          level: "warning",
          detail: `Down ${usedLabel} of your ${limitLabel} limit today.`,
        });
      } else {
        checks.push({
          id: "daily-loss-limit",
          label: `Daily loss limit (${limitLabel})`,
          level: "ok",
          detail:
            netPnlTodayMinor >= 0n
              ? `No net loss today (${formatMinorAmount(netPnlTodayMinor, currency)}).`
              : `Down ${usedLabel} of your ${limitLabel} limit today.`,
        });
      }
    }
  }

  let level: DailyRiskSnapshot["level"];
  if (!hasRules || checks.length === 0) level = "no-rules";
  else if (checks.some((check) => check.level === "breached")) level = "breached";
  else if (checks.some((check) => check.level === "warning")) level = "warning";
  else if (checks.every((check) => check.level === "ok")) level = "ok";
  else level = "unknown";

  return {
    timezone,
    dayKey,
    hasRules,
    tradesToday: openedToday.length,
    closedTradesToday: closedToday.length,
    currency,
    netPnlTodayMinor,
    largestPlannedRiskPercent,
    checks,
    level,
  };
}

// ---------------------------------------------------------------------------
// Pre-save warnings for one trade
// ---------------------------------------------------------------------------

export interface TradeRiskContext {
  maxRiskPerTradePercent: number | null;
  maxTradesPerDay: number | null;
  minRiskReward: number | null;
  /** Daily loss limit in major units (shown in the form copy only). */
  dailyLossLimitMajor: number | null;
  hasRules: boolean;
  tradesToday: number;
  dailyLossBreached: boolean;
}

export interface TradeGuardrailFlag {
  id: "max-risk-per-trade" | "max-trades-per-day" | "daily-loss-limit" | "min-risk-reward";
  level: "warning" | "breached";
  message: string;
}

export interface TradeProposal {
  /** True when this save creates a new trade (adds to today's count). */
  isNew: boolean;
  plannedRiskPercent: number | null;
  rewardRiskRatio: number | null;
}

/** Packs the serializable context the trade form needs (safe for client props). */
export function toTradeRiskContext(
  config: RiskGuardrailsConfig,
  snapshot: DailyRiskSnapshot,
): TradeRiskContext {
  return {
    maxRiskPerTradePercent: config.maxRiskPerTradePercent,
    maxTradesPerDay: config.maxTradesPerDay,
    minRiskReward: config.minRiskReward,
    dailyLossLimitMajor: config.dailyLossLimitMajor,
    hasRules: hasEnforceableRules(config),
    tradesToday: snapshot.tradesToday,
    dailyLossBreached: snapshot.checks.some(
      (check) => check.id === "daily-loss-limit" && check.level === "breached",
    ),
  };
}

/** Warnings for the trade currently being journaled. Never blocks a save. */
export function assessTradeProposal({
  context,
  proposal,
}: {
  context: TradeRiskContext;
  proposal: TradeProposal;
}): TradeGuardrailFlag[] {
  const flags: TradeGuardrailFlag[] = [];

  if (proposal.isNew && context.maxTradesPerDay !== null && context.tradesToday >= context.maxTradesPerDay) {
    flags.push({
      id: "max-trades-per-day",
      level: "breached",
      message: `You have already opened ${context.tradesToday} trade(s) today — this would be beyond your ${context.maxTradesPerDay}-trade limit.`,
    });
  }

  if (context.dailyLossBreached) {
    flags.push({
      id: "daily-loss-limit",
      level: "breached",
      message: "Your daily loss limit has already been reached today. Another trade keeps you outside your own rule.",
    });
  }

  if (context.maxRiskPerTradePercent !== null && proposal.plannedRiskPercent !== null) {
    if (proposal.plannedRiskPercent > context.maxRiskPerTradePercent) {
      flags.push({
        id: "max-risk-per-trade",
        level: "breached",
        message: `This trade risks ${proposal.plannedRiskPercent}% — above your ${context.maxRiskPerTradePercent}% cap.`,
      });
    } else if (proposal.plannedRiskPercent === context.maxRiskPerTradePercent) {
      flags.push({
        id: "max-risk-per-trade",
        level: "warning",
        message: `This trade is exactly at your ${context.maxRiskPerTradePercent}% risk cap.`,
      });
    }
  }

  if (
    context.minRiskReward !== null &&
    proposal.rewardRiskRatio !== null &&
    proposal.rewardRiskRatio < context.minRiskReward
  ) {
    flags.push({
      id: "min-risk-reward",
      level: "warning",
      message: `Planned reward:risk is 1:${proposal.rewardRiskRatio.toFixed(2)} — below your 1:${context.minRiskReward} minimum.`,
    });
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Small calculators shared by the form and tests
// ---------------------------------------------------------------------------

/** Planned reward:risk ratio from prices (direction-independent). */
export function rewardRiskFromPrices({
  entry,
  stop,
  target,
}: {
  entry: string | number;
  stop: string | number;
  target: string | number;
}): number | null {
  const entryPrice = Number(entry);
  const stopPrice = Number(stop);
  const targetPrice = Number(target);
  if (![entryPrice, stopPrice, targetPrice].every((value) => Number.isFinite(value) && value > 0)) {
    return null;
  }
  const risk = Math.abs(entryPrice - stopPrice);
  const reward = Math.abs(targetPrice - entryPrice);
  if (risk === 0 || reward === 0) return null;
  return reward / risk;
}

/** Planned risk as a percent of the account's starting balance. */
export function riskPercentOfBalance({
  plannedRiskMinor,
  balanceMinor,
}: {
  plannedRiskMinor: bigint;
  balanceMinor: bigint;
}): number | null {
  if (plannedRiskMinor <= 0n || balanceMinor <= 0n) return null;
  const percent = (Number(plannedRiskMinor) / Number(balanceMinor)) * 100;
  return Number.isFinite(percent) ? Math.round(percent * 100) / 100 : null;
}

// ---------------------------------------------------------------------------
// Rule copy shared by settings and summaries
// ---------------------------------------------------------------------------

export const RISK_RULE_META: Record<RiskRuleType, { label: string; help: string; placeholder: string }> = {
  MAX_RISK_PER_TRADE: {
    label: "Max risk per trade (%)",
    help: "Warn when a trade's planned risk exceeds this percentage of the account's starting balance.",
    placeholder: "e.g. 1",
  },
  MAX_TRADES_PER_DAY: {
    label: "Max trades per day",
    help: "Warn when you record more trades today than this whole-number limit.",
    placeholder: "e.g. 3",
  },
  MIN_RISK_REWARD: {
    label: "Minimum reward:risk",
    help: "Warn when the planned target gives less reward than this multiple of the planned risk (2 means 1:2).",
    placeholder: "e.g. 2",
  },
  DAILY_LOSS_LIMIT: {
    label: "Daily loss limit (account currency)",
    help: "Warn when today's realized net loss on closed trades reaches this amount in the account currency.",
    placeholder: "e.g. 200",
  },
  PREFERRED_SESSIONS: {
    label: "Preferred sessions",
    help: "Comma-separated sessions (SYDNEY, TOKYO, LONDON, NEW_YORK) for your own tracking.",
    placeholder: "LONDON, NEW_YORK",
  },
  REQUIRED_ENTRY_CONFIRMATION: {
    label: "Required entry confirmation",
    help: "A short note describing the confirmation you require before entering (for your own checklist).",
    placeholder: "e.g. H1 BOS + FVG retest",
  },
};

/** Human-readable rule line for settings lists. */
export function describeRiskRule(ruleType: string, value: string): string {
  switch (ruleType) {
    case "MAX_RISK_PER_TRADE":
      return `Max ${value}% risk per trade`;
    case "MAX_TRADES_PER_DAY":
      return `Max ${value} trades per day`;
    case "MIN_RISK_REWARD":
      return `Minimum reward:risk 1:${value}`;
    case "DAILY_LOSS_LIMIT":
      return `Daily loss limit ${value} (account currency)`;
    case "PREFERRED_SESSIONS":
      return `Preferred sessions · ${value}`;
    case "REQUIRED_ENTRY_CONFIRMATION":
      return `Required entry confirmation · ${value}`;
    default:
      return `${ruleType.replaceAll("_", " ").toLowerCase()} · ${value}`;
  }
}

/**
 * Converts a parsed config into the numeric rule shapes used by the
 * adherence reports. The daily loss limit needs an account currency, so it is
 * omitted when the period spans no single currency.
 */
export function toPersonalRules(config: RiskGuardrailsConfig, currency: string | null): PersonalRule[] {
  const rules: PersonalRule[] = [];
  if (config.maxRiskPerTradePercent !== null) {
    rules.push({ ruleType: "MAX_RISK_PER_TRADE", limitPercent: config.maxRiskPerTradePercent });
  }
  if (config.maxTradesPerDay !== null) {
    rules.push({ ruleType: "MAX_TRADES_PER_DAY", limit: config.maxTradesPerDay });
  }
  if (config.dailyLossLimitMajor !== null && currency) {
    rules.push({
      ruleType: "DAILY_LOSS_LIMIT",
      limitMinor: toMinorUnits(config.dailyLossLimitMajor, currency),
      currency,
    });
  }
  return rules;
}
