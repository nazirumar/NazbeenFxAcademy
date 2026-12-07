import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fail, ok, type ApiResult } from "@/types/api";
import { toMinorUnits } from "@/modules/journal/trade-calculations";
import type { JournalAccountInput, StrategyInput } from "@/modules/journal/schemas";
import type { AnalyticsTradeRow, AnalyticsFilterInfo } from "@/modules/journal/analytics";
import type { GuardrailTradeRow } from "@/modules/journal/risk-guardrails";
import type { MistakeRow } from "@/modules/journal/reports";

/**
 * Journal data access (Phase 07) — EVERY query is scoped by userId. A record
 * owned by someone else is indistinguishable from a missing one (no IDOR
 * oracle). Multi-record writes run in transactions. Starter SMC/ICT setups
 * and mistake labels are seeded once per user and remain fully editable.
 */

export const STARTER_SETUPS = [
  "Liquidity Sweep", "MSS", "FVG", "Order Block", "Breaker Block",
  "Premium/Discount", "Displacement", "BOS", "CRT", "Other",
] as const;

export const STARTER_MISTAKES = [
  "Overtrading", "Revenge trading", "Entered without confirmation", "Ignored stop-loss",
  "Moved stop-loss improperly", "Exited too early", "Entered too late", "Increased risk impulsively",
  "Traded outside preferred session", "Traded during restricted news", "Failed to follow strategy", "Other",
] as const;

/** Creates the starter SMC/ICT classifications once per user (idempotent). */
export async function ensureJournalStarters(userId: string): Promise<void> {
  const existing = await db.tradingSetup.findFirst({ where: { userId }, select: { id: true } });
  if (existing) return;
  await db.tradingSetup.createMany({
    data: STARTER_SETUPS.map((name) => ({ userId, name, description: "Starter classification — edit or remove freely." })),
    skipDuplicates: true,
  });
  await db.tradingMistake.createMany({
    data: STARTER_MISTAKES.map((label) => ({ userId, label })),
    skipDuplicates: true,
  });
  await db.journalPreferences.upsert({
    where: { userId },
    create: { userId, timezone: "UTC" },
    update: {},
  });
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export async function listAccounts(userId: string, includeArchived = false) {
  return db.tradingAccount.findMany({
    where: { userId, ...(includeArchived ? {} : { archived: false }) },
    orderBy: [{ archived: "asc" }, { createdAt: "desc" }],
  });
}

export async function getOwnedAccount(userId: string, accountId: string) {
  return db.tradingAccount.findFirst({ where: { id: accountId, userId } });
}

export async function createAccount(userId: string, input: JournalAccountInput): Promise<ApiResult<{ id: string }>> {
  const initialBalanceMinor = toMinorUnits(input.initialBalance, input.baseCurrency);
  const account = await db.tradingAccount.create({
    data: {
      userId,
      name: input.name,
      brokerName: input.brokerName || null,
      accountType: input.accountType,
      baseCurrency: input.baseCurrency,
      initialBalance: initialBalanceMinor,
      startingDate: input.startingDate ? new Date(`${input.startingDate}T00:00:00Z`) : null,
      notes: input.notes || null,
    },
    select: { id: true },
  });
  return ok(account);
}

export async function updateAccount(
  userId: string,
  accountId: string,
  input: JournalAccountInput & { archived: boolean },
): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedAccount(userId, accountId);
  if (!owned) return fail("NOT_FOUND", "Account not found.");
  const initialBalanceMinor = toMinorUnits(input.initialBalance, input.baseCurrency);
  await db.tradingAccount.update({
    where: { id: accountId },
    data: {
      name: input.name,
      brokerName: input.brokerName || null,
      accountType: input.accountType,
      baseCurrency: input.baseCurrency,
      initialBalance: initialBalanceMinor,
      startingDate: input.startingDate ? new Date(`${input.startingDate}T00:00:00Z`) : null,
      notes: input.notes || null,
      archived: input.archived,
    },
    select: { id: true },
  });
  return ok({ id: accountId });
}

export async function deleteAccount(userId: string, accountId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedAccount(userId, accountId);
  if (!owned) return fail("NOT_FOUND", "Account not found.");
  await db.tradingAccount.delete({ where: { id: accountId } }); // trades SetNull via FK
  return ok({ id: accountId });
}

// ---------------------------------------------------------------------------
// Strategies & setups
// ---------------------------------------------------------------------------

export async function listStrategies(userId: string, includeArchived = false) {
  return db.tradingStrategy.findMany({
    where: { userId, ...(includeArchived ? {} : { archived: false }) },
    orderBy: { createdAt: "desc" },
    include: { setups: { where: { archived: false }, orderBy: { name: "asc" } } },
  });
}

export async function getOwnedStrategy(userId: string, strategyId: string) {
  return db.tradingStrategy.findFirst({ where: { id: strategyId, userId } });
}

export async function createStrategy(userId: string, input: StrategyInput): Promise<ApiResult<{ id: string }>> {
  const clash = await db.tradingStrategy.findUnique({
    where: { userId_name: { userId, name: input.name } },
    select: { id: true },
  });
  if (clash) return fail("CONFLICT", "A strategy with that name already exists.");
  const strategy = await db.tradingStrategy.create({
    data: {
      userId,
      name: input.name,
      description: input.description || null,
      approach: input.approach || null,
      instruments: input.instruments,
      sessions: input.sessions,
      timeframes: input.timeframes,
      riskRules: input.riskRules || null,
      entryCriteria: input.entryCriteria || null,
      exitCriteria: input.exitCriteria || null,
    },
    select: { id: true },
  });
  return ok(strategy);
}

export async function updateStrategy(userId: string, strategyId: string, input: StrategyInput & { archived: boolean }): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedStrategy(userId, strategyId);
  if (!owned) return fail("NOT_FOUND", "Strategy not found.");
  await db.tradingStrategy.update({
    where: { id: strategyId },
    data: {
      name: input.name,
      description: input.description || null,
      approach: input.approach || null,
      instruments: input.instruments,
      sessions: input.sessions,
      timeframes: input.timeframes,
      riskRules: input.riskRules || null,
      entryCriteria: input.entryCriteria || null,
      exitCriteria: input.exitCriteria || null,
      archived: input.archived,
    },
    select: { id: true },
  });
  return ok({ id: strategyId });
}

export async function deleteStrategy(userId: string, strategyId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedStrategy(userId, strategyId);
  if (!owned) return fail("NOT_FOUND", "Strategy not found.");
  await db.tradingStrategy.delete({ where: { id: strategyId } });
  return ok({ id: strategyId });
}

export async function listSetups(userId: string, includeArchived = false) {
  return db.tradingSetup.findMany({
    where: { userId, ...(includeArchived ? {} : { archived: false }) },
    orderBy: { name: "asc" },
    include: { strategy: { select: { name: true } } },
  });
}

export async function getOwnedSetup(userId: string, setupId: string) {
  return db.tradingSetup.findFirst({ where: { id: setupId, userId } });
}

export async function createSetup(
  userId: string,
  input: { name: string; strategyId?: string; description?: string },
): Promise<ApiResult<{ id: string }>> {
  if (input.strategyId) {
    const owned = await getOwnedStrategy(userId, input.strategyId);
    if (!owned) return fail("NOT_FOUND", "Strategy not found.");
  }
  const clash = await db.tradingSetup.findUnique({
    where: { userId_name: { userId, name: input.name } },
    select: { id: true },
  });
  if (clash) return fail("CONFLICT", "A setup with that name already exists.");
  const setup = await db.tradingSetup.create({
    data: {
      userId,
      name: input.name,
      strategyId: input.strategyId || null,
      description: input.description || null,
    },
    select: { id: true },
  });
  return ok(setup);
}

export async function deleteSetup(userId: string, setupId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedSetup(userId, setupId);
  if (!owned) return fail("NOT_FOUND", "Setup not found.");
  await db.tradingSetup.delete({ where: { id: setupId } });
  return ok({ id: setupId });
}

// ---------------------------------------------------------------------------
// Trades — list with server-side filtering and pagination
// ---------------------------------------------------------------------------

export interface TradeFilters extends AnalyticsFilterInfo {
  status?: "OPEN" | "CLOSED" | "CANCELLED";
  direction?: "BUY" | "SELL";
  accountId?: string;
  result?: "WIN" | "LOSS" | "BREAK_EVEN";
  search?: string;
  sort?: "date_desc" | "date_asc" | "pnl_desc" | "pnl_asc" | "r_desc" | "r_asc";
  page?: number;
  pageSize?: number;
}

function tradeWhere(userId: string, filters: TradeFilters): Prisma.JournalTradeWhereInput {
  const where: Prisma.JournalTradeWhereInput = { userId };
  if (filters.status) where.status = filters.status;
  if (filters.direction) where.direction = filters.direction;
  if (filters.accountId) where.accountId = filters.accountId;
  if (filters.symbol) where.symbol = { contains: filters.symbol.toUpperCase() };
  if (filters.strategyId) where.strategyId = filters.strategyId;
  if (filters.setupId) where.setupId = filters.setupId;
  if (filters.session) where.session = filters.session;
  if (filters.timeframe) where.entryTimeframe = filters.timeframe;
  if (filters.from || filters.to) {
    where.closeAt = {
      ...(filters.from ? { gte: filters.from } : {}),
      ...(filters.to ? { lte: filters.to } : {}),
    };
  }
  if (filters.result) {
    where.status = "CLOSED";
    where.netPnlMinor =
      filters.result === "WIN" ? { gt: 0 } : filters.result === "LOSS" ? { lt: 0 } : { equals: 0 };
  }
  if (filters.search) {
    where.OR = [
      { symbol: { contains: filters.search.toUpperCase() } },
      { entryReasoning: { contains: filters.search, mode: "insensitive" } },
      { lessonsLearned: { contains: filters.search, mode: "insensitive" } },
    ];
  }
  return where;
}

const TRADE_SORTS: Record<string, Prisma.JournalTradeOrderByWithRelationInput[]> = {
  date_desc: [{ openAt: "desc" }],
  date_asc: [{ openAt: "asc" }],
  pnl_desc: [{ netPnlMinor: "desc" }, { openAt: "desc" }],
  pnl_asc: [{ netPnlMinor: "asc" }, { openAt: "desc" }],
  r_desc: [{ rMultiple: "desc" }, { openAt: "desc" }],
  r_asc: [{ rMultiple: "asc" }, { openAt: "desc" }],
};

export async function listTrades(userId: string, filters: TradeFilters) {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 20, 5), 100);
  const page = Math.max(filters.page ?? 1, 1);
  const where = tradeWhere(userId, filters);
  const orderBy = TRADE_SORTS[filters.sort ?? "date_desc"] ?? TRADE_SORTS.date_desc!;
  const [total, trades] = await Promise.all([
    db.journalTrade.count({ where }),
    db.journalTrade.findMany({
      where,
      orderBy,
      take: pageSize,
      skip: (page - 1) * pageSize,
      include: {
        strategy: { select: { name: true } },
        account: { select: { name: true, baseCurrency: true } },
      },
    }),
  ]);
  return { trades, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getOwnedTrade(userId: string, tradeId: string) {
  return db.journalTrade.findFirst({
    where: { id: tradeId, userId },
    include: {
      strategy: { select: { name: true } },
      setup: { select: { name: true } },
      account: { select: { name: true, baseCurrency: true, initialBalance: true } },
      screenshots: { orderBy: { createdAt: "desc" } },
      mistakes: { orderBy: { createdAt: "asc" } },
    },
  });
}

/** Builds an AnalyticsTradeRow from a stored trade (for pure engines). */
function toAnalyticsRow(trade: {
  status: string;
  netPnlMinor: bigint | null;
  grossPnlMinor: bigint | null;
  plannedRiskMinor: bigint | null;
  plannedRiskPercent: Prisma.Decimal | null;
  rMultiple: Prisma.Decimal | null;
  accountCurrency: string;
  symbol: string;
  strategyId: string | null;
  setupId: string | null;
  session: string | null;
  entryTimeframe: string | null;
  closeAt: Date | null;
  disciplineRating: number | null;
}): AnalyticsTradeRow {
  return {
    status: trade.status as AnalyticsTradeRow["status"],
    netPnlMinor: trade.netPnlMinor,
    grossPnlMinor: trade.grossPnlMinor,
    plannedRiskMinor: trade.plannedRiskMinor,
    plannedRiskPercent: trade.plannedRiskPercent ? trade.plannedRiskPercent.toString() : null,
    // Engine rule mirrored here: realized risk = |net| for losses, planned otherwise.
    realizedRiskMinor:
      trade.netPnlMinor === null
        ? null
        : trade.netPnlMinor < 0n
          ? -trade.netPnlMinor
          : trade.plannedRiskMinor,
    rMultiple: trade.rMultiple ? trade.rMultiple.toString() : null,
    accountCurrency: trade.accountCurrency,
    symbol: trade.symbol,
    strategyId: trade.strategyId,
    setupId: trade.setupId,
    session: trade.session,
    entryTimeframe: trade.entryTimeframe,
    closeAt: trade.closeAt,
    disciplineRating: trade.disciplineRating,
  };
}

/** Loads filtered trades as analytics rows (single query, indexed filters). */
export async function loadAnalyticsRows(userId: string, filters: TradeFilters): Promise<AnalyticsTradeRow[]> {
  const where = tradeWhere(userId, { ...filters, status: "CLOSED" });
  const trades = await db.journalTrade.findMany({
    where,
    orderBy: { closeAt: "asc" },
    select: {
      status: true,
      netPnlMinor: true,
      grossPnlMinor: true,
      plannedRiskMinor: true,
      plannedRiskPercent: true,
      rMultiple: true,
      accountCurrency: true,
      symbol: true,
      strategyId: true,
      setupId: true,
      session: true,
      entryTimeframe: true,
      closeAt: true,
      disciplineRating: true,
    },
  });
  return trades.map(toAnalyticsRow);
}

/**
 * Loads only the trades needed to evaluate today's guardrails. The window
 * covers the widest timezone offset so a local day is never truncated.
 */
export async function loadRiskTradeRows(userId: string, since: Date): Promise<GuardrailTradeRow[]> {
  const trades = await db.journalTrade.findMany({
    where: {
      userId,
      OR: [{ openAt: { gte: since } }, { closeAt: { gte: since } }],
    },
    orderBy: { openAt: "desc" },
    select: {
      status: true,
      openAt: true,
      closeAt: true,
      netPnlMinor: true,
      plannedRiskPercent: true,
      accountCurrency: true,
    },
  });
  return trades.map((trade) => ({
    status: trade.status,
    openAt: trade.openAt,
    closeAt: trade.closeAt,
    netPnlMinor: trade.netPnlMinor,
    plannedRiskPercent: trade.plannedRiskPercent ? trade.plannedRiskPercent.toString() : null,
    accountCurrency: trade.accountCurrency,
  }));
}

export async function loadMistakeRows(userId: string, filters: TradeFilters = {}): Promise<MistakeRow[]> {
  const where: Prisma.TradeMistakeLogWhereInput = {
    userId,
    trade: {
      ...(filters.strategyId ? { strategyId: filters.strategyId } : {}),
      ...(filters.accountId ? { accountId: filters.accountId } : {}),
    },
  };
  const logs = await db.tradeMistakeLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: { label: true, createdAt: true, trade: { select: { strategyId: true, closeAt: true, disciplineRating: true, status: true } } },
    take: 5000,
  });
  return logs.map((log) => ({
    label: log.label,
    strategyId: log.trade.strategyId,
    closeAt: log.trade.closeAt,
    disciplineRating: log.trade.disciplineRating,
    status: log.trade.status as MistakeRow["status"],
  }));
}

// ---------------------------------------------------------------------------
// Mistakes catalogue & rules
// ---------------------------------------------------------------------------

export async function listMistakeLabels(userId: string) {
  return db.tradingMistake.findMany({
    where: { userId, archived: false },
    orderBy: { label: "asc" },
  });
}

export async function addMistakeLabel(userId: string, label: string): Promise<ApiResult<{ id: string }>> {
  const mistake = await db.tradingMistake.upsert({
    where: { userId_label: { userId, label } },
    create: { userId, label },
    update: { archived: false },
    select: { id: true },
  });
  return ok(mistake);
}

export async function archiveMistakeLabel(userId: string, mistakeId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await db.tradingMistake.findFirst({ where: { id: mistakeId, userId }, select: { id: true } });
  if (!owned) return fail("NOT_FOUND", "Mistake label not found.");
  await db.tradingMistake.update({ where: { id: mistakeId }, data: { archived: true }, select: { id: true } });
  return ok({ id: mistakeId });
}

export async function listRules(userId: string) {
  return db.tradingRule.findMany({ where: { userId }, orderBy: { ruleType: "asc" } });
}

export async function upsertRule(userId: string, ruleType: string, value: string): Promise<ApiResult<{ id: string }>> {
  const rule = await db.tradingRule.upsert({
    where: { userId_ruleType: { userId, ruleType: ruleType as never } },
    create: { userId, ruleType: ruleType as never, value },
    update: { value },
    select: { id: true },
  });
  return ok(rule);
}

export async function deleteRule(userId: string, ruleId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await db.tradingRule.findFirst({ where: { id: ruleId, userId }, select: { id: true } });
  if (!owned) return fail("NOT_FOUND", "Rule not found.");
  await db.tradingRule.delete({ where: { id: ruleId }, select: { id: true } });
  return ok({ id: ruleId });
}

// ---------------------------------------------------------------------------
// Reviews & preferences
// ---------------------------------------------------------------------------

export async function listReviews(userId: string) {
  return db.tradeReview.findMany({
    where: { userId },
    orderBy: [{ periodStart: "desc" }, { periodType: "asc" }],
    include: { account: { select: { name: true } } },
  });
}

export async function getOwnedReview(userId: string, reviewId: string) {
  return db.tradeReview.findFirst({ where: { id: reviewId, userId } });
}

export async function getPreferences(userId: string) {
  return db.journalPreferences.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

// ---------------------------------------------------------------------------
// Reviews: create/update/delete are in actions (they need the summary too).
// ---------------------------------------------------------------------------
