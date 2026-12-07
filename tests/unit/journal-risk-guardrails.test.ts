import { describe, expect, it } from "vitest";
import {
  assessDailyRisk,
  assessTradeProposal,
  dayKeyFor,
  parseRiskGuardrails,
  rewardRiskFromPrices,
  riskPercentOfBalance,
  toPersonalRules,
  toTradeRiskContext,
  type GuardrailTradeRow,
} from "@/modules/journal/risk-guardrails";

const NOW = new Date("2026-03-10T12:00:00Z");

function trade(overrides: Partial<GuardrailTradeRow> = {}): GuardrailTradeRow {
  return {
    status: "OPEN",
    openAt: new Date("2026-03-10T09:00:00Z"),
    closeAt: null,
    netPnlMinor: null,
    plannedRiskPercent: null,
    accountCurrency: "USD",
    ...overrides,
  };
}

function config(overrides: Partial<ReturnType<typeof parseRiskGuardrails>> = {}) {
  return { ...parseRiskGuardrails([]), ...overrides } as ReturnType<typeof parseRiskGuardrails>;
}

describe("risk guardrail config", () => {
  it("parses valid rules and ignores invalid values", () => {
    const parsed = parseRiskGuardrails([
      { ruleType: "MAX_RISK_PER_TRADE", value: "1.5" },
      { ruleType: "MAX_TRADES_PER_DAY", value: "3" },
      { ruleType: "DAILY_LOSS_LIMIT", value: "200" },
      { ruleType: "MIN_RISK_REWARD", value: "2" },
      { ruleType: "PREFERRED_SESSIONS", value: "london, new_york" },
      { ruleType: "MAX_TRADES_PER_DAY", value: "2.5" },
      { ruleType: "MAX_RISK_PER_TRADE", value: "250" },
      { ruleType: "DAILY_LOSS_LIMIT", value: "-5" },
      { ruleType: "REQUIRED_ENTRY_CONFIRMATION", value: "  " },
      { ruleType: "REQUIRED_ENTRY_CONFIRMATION", value: "H1 BOS", active: false },
    ]);
    expect(parsed.maxRiskPerTradePercent).toBe(1.5);
    expect(parsed.maxTradesPerDay).toBe(3);
    expect(parsed.dailyLossLimitMajor).toBe(200);
    expect(parsed.minRiskReward).toBe(2);
    expect(parsed.preferredSessions).toEqual(["LONDON", "NEW_YORK"]);
    expect(parsed.requiredEntryConfirmation).toBeNull();
    expect(parsed.configuredCount).toBe(5);
  });

  it("builds adherence shapes, omitting the loss limit without a currency", () => {
    const parsed = parseRiskGuardrails([
      { ruleType: "MAX_RISK_PER_TRADE", value: "1" },
      { ruleType: "DAILY_LOSS_LIMIT", value: "200" },
    ]);
    expect(toPersonalRules(parsed, "USD")).toEqual([
      { ruleType: "MAX_RISK_PER_TRADE", limitPercent: 1 },
      { ruleType: "DAILY_LOSS_LIMIT", limitMinor: 20000n, currency: "USD" },
    ]);
    expect(toPersonalRules(parsed, null)).toEqual([{ ruleType: "MAX_RISK_PER_TRADE", limitPercent: 1 }]);
  });
});

describe("daily guardrails", () => {
  it("uses the local day boundary for the journal timezone", () => {
    expect(dayKeyFor(new Date("2026-03-10T23:30:00Z"), "UTC")).toBe("2026-03-10");
    expect(dayKeyFor(new Date("2026-03-10T23:30:00Z"), "America/New_York")).toBe("2026-03-10");
    expect(dayKeyFor(new Date("2026-03-11T02:00:00Z"), "America/New_York")).toBe("2026-03-10");
    expect(dayKeyFor(new Date("2026-03-10T23:30:00Z"), "Asia/Tokyo")).toBe("2026-03-11");
  });

  it("counts only non-cancelled trades opened today and warns at the limit", () => {
    const rows = [
      trade(),
      trade({ openAt: new Date("2026-03-10T10:00:00Z") }),
      trade({ openAt: new Date("2026-03-10T11:00:00Z") }),
      trade({ status: "CANCELLED" }),
      trade({ openAt: new Date("2026-03-09T10:00:00Z") }),
    ];
    const atLimit = assessDailyRisk({ config: config({ maxTradesPerDay: 3, configuredCount: 1 }), rows, timezone: "UTC", now: NOW });
    expect(atLimit.tradesToday).toBe(3);
    expect(atLimit.checks.find((check) => check.id === "max-trades-per-day")?.level).toBe("warning");
    expect(atLimit.level).toBe("warning");

    const over = assessDailyRisk({ config: config({ maxTradesPerDay: 2, configuredCount: 1 }), rows, timezone: "UTC", now: NOW });
    expect(over.checks.find((check) => check.id === "max-trades-per-day")?.level).toBe("breached");
    expect(over.level).toBe("breached");
  });

  it("evaluates the daily loss limit per currency and reports mixed days honestly", () => {
    const rows = [
      trade({ status: "CLOSED", closeAt: new Date("2026-03-10T09:00:00Z"), netPnlMinor: -30000n }),
      trade({ status: "CLOSED", closeAt: new Date("2026-03-10T10:00:00Z"), netPnlMinor: -25000n }),
      trade({ status: "CLOSED", closeAt: new Date("2026-03-09T10:00:00Z"), netPnlMinor: -90000n }),
    ];
    const snapshot = assessDailyRisk({
      config: config({ dailyLossLimitMajor: 500, configuredCount: 1 }),
      rows,
      timezone: "UTC",
      now: NOW,
    });
    expect(snapshot.currency).toBe("USD");
    expect(snapshot.netPnlTodayMinor).toBe(-55000n);
    const check = snapshot.checks.find((item) => item.id === "daily-loss-limit");
    expect(check?.level).toBe("breached");
    expect(check?.detail).toContain("500.00");

    const mixed = assessDailyRisk({
      config: config({ dailyLossLimitMajor: 500, configuredCount: 1 }),
      rows: [...rows, trade({ status: "CLOSED", closeAt: new Date("2026-03-10T11:00:00Z"), netPnlMinor: -1000n, accountCurrency: "NGN" })],
      timezone: "UTC",
      now: NOW,
    });
    expect(mixed.currency).toBeNull();
    expect(mixed.checks.find((check) => check.id === "daily-loss-limit")?.level).toBe("unknown");
  });

  it("flags the largest planned risk of the day and stays honest without data", () => {
    const rows = [
      trade({ plannedRiskPercent: "0.5" }),
      trade({ plannedRiskPercent: "2.5" }),
    ];
    const breached = assessDailyRisk({
      config: config({ maxRiskPerTradePercent: 1, configuredCount: 1 }),
      rows,
      timezone: "UTC",
      now: NOW,
    });
    expect(breached.largestPlannedRiskPercent).toBe(2.5);
    expect(breached.checks.find((check) => check.id === "max-risk-per-trade")?.level).toBe("breached");

    const untested = assessDailyRisk({
      config: config({ maxRiskPerTradePercent: 1, configuredCount: 1 }),
      rows: [trade()],
      timezone: "UTC",
      now: NOW,
    });
    expect(untested.checks.find((check) => check.id === "max-risk-per-trade")?.level).toBe("unknown");
    expect(untested.level).toBe("unknown");
  });

  it("reports no-rules instead of pretending everything is fine", () => {
    const snapshot = assessDailyRisk({ config: config(), rows: [trade()], timezone: "UTC", now: NOW });
    expect(snapshot.hasRules).toBe(false);
    expect(snapshot.level).toBe("no-rules");
    expect(snapshot.checks).toHaveLength(0);
  });

  it("does not treat tracking-only rules as enforceable guardrails", () => {
    const cfg = parseRiskGuardrails([{ ruleType: "PREFERRED_SESSIONS", value: "LONDON" }]);
    expect(cfg.configuredCount).toBe(1);
    const snapshot = assessDailyRisk({ config: cfg, rows: [trade()], timezone: "UTC", now: NOW });
    expect(snapshot.hasRules).toBe(false);
    expect(snapshot.level).toBe("no-rules");
    expect(toTradeRiskContext(cfg, snapshot).hasRules).toBe(false);
  });
});

describe("trade proposal warnings", () => {
  const context = {
    maxRiskPerTradePercent: 1,
    maxTradesPerDay: 2,
    minRiskReward: 2,
    dailyLossLimitMajor: 500,
    hasRules: true,
    tradesToday: 2,
    dailyLossBreached: false,
  };

  it("warns when a new trade would exceed today's count", () => {
    const flags = assessTradeProposal({
      context,
      proposal: { isNew: true, plannedRiskPercent: 0.5, rewardRiskRatio: 3 },
    });
    expect(flags.map((flag) => flag.id)).toContain("max-trades-per-day");
    expect(flags.find((flag) => flag.id === "max-trades-per-day")?.level).toBe("breached");

    const edit = assessTradeProposal({
      context,
      proposal: { isNew: false, plannedRiskPercent: 0.5, rewardRiskRatio: 3 },
    });
    expect(edit.map((flag) => flag.id)).not.toContain("max-trades-per-day");
  });

  it("flags risk-cap and reward:risk breaches", () => {
    const flags = assessTradeProposal({
      context,
      proposal: { isNew: false, plannedRiskPercent: 2, rewardRiskRatio: 1.5 },
    });
    expect(flags.find((flag) => flag.id === "max-risk-per-trade")?.level).toBe("breached");
    expect(flags.find((flag) => flag.id === "min-risk-reward")?.level).toBe("warning");
  });

  it("carries the already-breached daily loss limit forward", () => {
    const flags = assessTradeProposal({
      context: { ...context, dailyLossBreached: true },
      proposal: { isNew: false, plannedRiskPercent: 0.5, rewardRiskRatio: 3 },
    });
    expect(flags.find((flag) => flag.id === "daily-loss-limit")?.level).toBe("breached");
  });

  it("packs a serializable context", () => {
    const cfg = config({ maxRiskPerTradePercent: 1, configuredCount: 1 });
    const snapshot = assessDailyRisk({ config: cfg, rows: [trade()], timezone: "UTC", now: NOW });
    const packed = toTradeRiskContext(cfg, snapshot);
    expect(packed).toEqual({
      maxRiskPerTradePercent: 1,
      maxTradesPerDay: null,
      minRiskReward: null,
      dailyLossLimitMajor: null,
      hasRules: true,
      tradesToday: 1,
      dailyLossBreached: false,
    });
  });
});

describe("risk calculators", () => {
  it("computes reward:risk without depending on direction", () => {
    expect(rewardRiskFromPrices({ entry: 1.1, stop: 1.09, target: 1.13 })).toBeCloseTo(3);
    expect(rewardRiskFromPrices({ entry: "1.1", stop: "1.11", target: "1.07" })).toBeCloseTo(3);
    expect(rewardRiskFromPrices({ entry: 1.1, stop: 1.1, target: 1.2 })).toBeNull();
    expect(rewardRiskFromPrices({ entry: 0, stop: 1.1, target: 1.2 })).toBeNull();
  });

  it("computes planned risk as a percent of starting balance", () => {
    expect(riskPercentOfBalance({ plannedRiskMinor: 10000n, balanceMinor: 1000000n })).toBe(1);
    expect(riskPercentOfBalance({ plannedRiskMinor: 5000n, balanceMinor: 1000000n })).toBe(0.5);
    expect(riskPercentOfBalance({ plannedRiskMinor: 0n, balanceMinor: 1000000n })).toBeNull();
    expect(riskPercentOfBalance({ plannedRiskMinor: 100n, balanceMinor: 0n })).toBeNull();
  });
});
