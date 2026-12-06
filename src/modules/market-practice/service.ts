import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { ServiceResult } from "@/lib/api";
import {
  canRevealNext,
  isValidLots,
  pipsToPrice,
  pnlCents,
  resolveBarExit,
  resolvePrediction,
  sanitizeCandles,
  type Candle,
  type PracticeDirection,
  type PredictionDirection,
} from "@/modules/market-practice/engine";
import { fetchEurUsdCandles, MARKET_DATA_DISCLAIMER, MARKET_DATA_LABEL } from "@/modules/market-practice/candles";
import type { DrillView, PredictionView, ReplaySessionView, TradeView } from "@/modules/market-practice/types";

/**
 * Persistence for Market Lab and Market Replay.
 *
 * Every read is scoped to the session user. Candles are frozen into the row at
 * creation, so a drill or replay cannot silently change when the upstream feed
 * updates. Only revealed bars are ever returned to the browser.
 */

const BAR_COUNT = 360;
const START_OFFSET = 61; // leaves 60 future bars for the drill
const MAX_OPEN_TRADES = 1;

/** Error codes align with the shared API envelope so routes can pass these straight through. */
function toNumber(value: Prisma.Decimal | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return Number(value);
}

function toDecimal(value: number): string {
  return value.toFixed(8);
}

async function loadCandles(): Promise<ServiceResult<Candle[]>> {
  const result = await fetchEurUsdCandles({ interval: "1h", count: BAR_COUNT });
  if (!result.ok) return { ok: false, code: "PROVIDER_ERROR", message: result.message };
  return { ok: true, data: result.candles };
}

export async function createDrill(userId: string): Promise<ServiceResult<{ id: string }>> {
  const candles = await loadCandles();
  if (!candles.ok) return candles;
  const cursor = Math.max(0, candles.data.length - START_OFFSET);
  const drill = await db.marketLabDrill.create({
    data: {
      userId,
      symbol: "EURUSD",
      timeframe: "1h",
      source: "yahoo",
      candles: candles.data as unknown as Prisma.InputJsonValue,
      cursor,
      status: "ACTIVE",
    },
  });
  return { ok: true, data: { id: drill.id } };
}

async function drillView(row: {
  id: string;
  symbol: string;
  timeframe: string;
  source: string;
  candles: Prisma.JsonValue;
  cursor: number;
  status: string;
  createdAt: Date;
  predictions: Array<{
    id: string;
    atIndex: number;
    atTime: Date;
    atClose: Prisma.Decimal;
    direction: string;
    note: string | null;
    outcome: string | null;
    resolvedClose: Prisma.Decimal | null;
    resolvedAt: Date | null;
  }>;
}): Promise<DrillView> {
  const candles = sanitizeCandles(row.candles);
  const revealed = candles.slice(0, Math.min(row.cursor, candles.length - 1) + 1);
  const predictions: PredictionView[] = row.predictions
    .slice()
    .sort((a, b) => a.atIndex - b.atIndex)
    .map((prediction) => ({
      id: prediction.id,
      atIndex: prediction.atIndex,
      atTime: prediction.atTime.toISOString(),
      atClose: Number(prediction.atClose),
      direction: prediction.direction as PredictionDirection,
      note: prediction.note,
      outcome: (prediction.outcome as PredictionView["outcome"]) ?? null,
      resolvedClose: toNumber(prediction.resolvedClose),
      resolvedAt: prediction.resolvedAt?.toISOString() ?? null,
    }));
  const settled = predictions.filter((prediction) => prediction.outcome !== null);
  const correct = settled.filter((prediction) => prediction.outcome === "CORRECT").length;

  return {
    id: row.id,
    symbol: row.symbol,
    timeframe: row.timeframe,
    sourceLabel: MARKET_DATA_LABEL,
    disclaimer: MARKET_DATA_DISCLAIMER,
    candles: revealed,
    cursor: row.cursor,
    totalBars: candles.length,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    predictions,
    stats: {
      settled: settled.length,
      correct,
      accuracy: settled.length > 0 ? Math.round((correct / settled.length) * 100) : null,
    },
    canReveal: canRevealNext(row.cursor, candles.length),
  };
}

export async function getDrill(userId: string, drillId: string): Promise<ServiceResult<DrillView>> {
  const row = await db.marketLabDrill.findFirst({
    where: { id: drillId, userId },
    include: { predictions: true },
  });
  if (!row) return { ok: false, code: "NOT_FOUND", message: "That drill could not be found." };
  return { ok: true, data: await drillView(row) };
}

export async function listDrills(userId: string): Promise<
  Array<{ id: string; createdAt: string; cursor: number; status: string; predictions: number; correct: number }>
> {
  const rows = await db.marketLabDrill.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 12,
    include: { predictions: { select: { outcome: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    cursor: row.cursor,
    status: row.status,
    predictions: row.predictions.filter((prediction) => prediction.outcome !== null).length,
    correct: row.predictions.filter((prediction) => prediction.outcome === "CORRECT").length,
  }));
}

export async function submitPrediction(input: {
  userId: string;
  drillId: string;
  direction: PredictionDirection;
  note?: string | null;
  atIndex: number;
}): Promise<ServiceResult<DrillView>> {
  const row = await db.marketLabDrill.findFirst({
    where: { id: input.drillId, userId: input.userId },
    include: { predictions: true },
  });
  if (!row) return { ok: false, code: "NOT_FOUND", message: "That drill could not be found." };
  if (row.status !== "ACTIVE") return { ok: false, code: "CONFLICT", message: "This drill is already complete." };
  if (input.atIndex !== row.cursor) {
    return { ok: false, code: "CONFLICT", message: "The drill has already advanced. Refresh to sync." };
  }

  const candles = sanitizeCandles(row.candles);
  if (!canRevealNext(row.cursor, candles.length)) {
    return { ok: false, code: "CONFLICT", message: "There are no further bars in this drill." };
  }
  const current = candles[row.cursor];
  const next = candles[row.cursor + 1];
  if (!current || !next) return { ok: false, code: "CONFLICT", message: "The drill snapshot is incomplete." };

  const { outcome } = resolvePrediction(input.direction, current.c, next.c);
  const nextCursor = row.cursor + 1;

  try {
    await db.$transaction([
      db.marketLabPrediction.create({
        data: {
          drillId: row.id,
          atIndex: row.cursor,
          atTime: new Date(current.t),
          atClose: toDecimal(current.c),
          direction: input.direction,
          note: input.note?.slice(0, 2_000) ?? null,
          outcome,
          resolvedClose: toDecimal(next.c),
          resolvedAt: new Date(next.t),
        },
      }),
      db.marketLabDrill.update({
        where: { id: row.id },
        data: { cursor: nextCursor, status: nextCursor >= candles.length - 1 ? "COMPLETED" : "ACTIVE" },
      }),
    ]);
  } catch {
    // The unique (drillId, atIndex) constraint is the real guard against a
    // double-submit racing this check.
    return { ok: false, code: "CONFLICT", message: "A prediction for this bar already exists." };
  }

  return getDrill(input.userId, row.id);
}

// ---------------------------------------------------------------------------
// Market Replay
// ---------------------------------------------------------------------------

export async function createReplaySession(userId: string): Promise<ServiceResult<{ id: string }>> {
  const candles = await loadCandles();
  if (!candles.ok) return candles;
  const cursor = Math.max(0, candles.data.length - START_OFFSET);
  const session = await db.marketReplaySession.create({
    data: {
      userId,
      symbol: "EURUSD",
      timeframe: "1h",
      source: "yahoo",
      candles: candles.data as unknown as Prisma.InputJsonValue,
      cursor,
      balanceCents: 1_000_000,
      status: "ACTIVE",
    },
  });
  return { ok: true, data: { id: session.id } };
}

function tradeView(row: {
  id: string;
  direction: string;
  lots: Prisma.Decimal;
  entryIndex: number;
  entryTime: Date;
  entryPrice: Prisma.Decimal;
  stopPrice: Prisma.Decimal | null;
  targetPrice: Prisma.Decimal | null;
  exitIndex: number | null;
  exitTime: Date | null;
  exitPrice: Prisma.Decimal | null;
  exitReason: string | null;
  pnlCents: number | null;
  status: string;
}): TradeView {
  return {
    id: row.id,
    direction: row.direction as PracticeDirection,
    lots: Number(row.lots),
    entryIndex: row.entryIndex,
    entryTime: row.entryTime.toISOString(),
    entryPrice: Number(row.entryPrice),
    stopPrice: toNumber(row.stopPrice),
    targetPrice: toNumber(row.targetPrice),
    exitIndex: row.exitIndex,
    exitTime: row.exitTime?.toISOString() ?? null,
    exitPrice: toNumber(row.exitPrice),
    exitReason: row.exitReason,
    pnlCents: row.pnlCents,
    status: row.status,
  };
}

function sessionView(row: {
  id: string;
  symbol: string;
  timeframe: string;
  candles: Prisma.JsonValue;
  cursor: number;
  balanceCents: number;
  status: string;
  createdAt: Date;
  trades: Parameters<typeof tradeView>[0][];
}): ReplaySessionView {
  const candles = sanitizeCandles(row.candles);
  const revealed = candles.slice(0, Math.min(row.cursor, candles.length - 1) + 1);
  const trades = row.trades.map(tradeView).sort((a, b) => a.entryIndex - b.entryIndex);
  const openTrade = trades.find((trade) => trade.status === "OPEN") ?? null;
  const currentClose = revealed.at(-1)?.c ?? null;
  const openPnl =
    openTrade && currentClose !== null
      ? pnlCents(openTrade.direction, openTrade.entryPrice, currentClose, openTrade.lots)
      : 0;
  const realized = trades.reduce((sum, trade) => sum + (trade.pnlCents ?? 0), 0);

  return {
    id: row.id,
    symbol: row.symbol,
    timeframe: row.timeframe,
    sourceLabel: MARKET_DATA_LABEL,
    disclaimer: MARKET_DATA_DISCLAIMER,
    candles: revealed,
    cursor: row.cursor,
    totalBars: candles.length,
    balanceCents: row.balanceCents,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    trades,
    openTrade,
    equityCents: row.balanceCents + openPnl,
    realizedPnlCents: realized,
    canReveal: canRevealNext(row.cursor, candles.length),
  };
}

export async function getReplaySession(userId: string, sessionId: string): Promise<ServiceResult<ReplaySessionView>> {
  const row = await db.marketReplaySession.findFirst({ where: { id: sessionId, userId }, include: { trades: true } });
  if (!row) return { ok: false, code: "NOT_FOUND", message: "That replay session could not be found." };
  return { ok: true, data: sessionView(row) };
}

export async function listReplaySessions(userId: string): Promise<
  Array<{ id: string; createdAt: string; status: string; balanceCents: number; trades: number }>
> {
  const rows = await db.marketReplaySession.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 12,
    include: { _count: { select: { trades: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    balanceCents: row.balanceCents,
    trades: row._count.trades,
  }));
}

export async function openReplayTrade(input: {
  userId: string;
  sessionId: string;
  direction: PracticeDirection;
  lots: number;
  stopPips: number;
  targetPips: number;
}): Promise<ServiceResult<ReplaySessionView>> {
  if (!isValidLots(input.lots)) {
    return { ok: false, code: "VALIDATION", message: "Lots must be between 0.01 and 10 in steps of 0.01." };
  }
  const distances = [input.stopPips, input.targetPips];
  if (!distances.every((pips) => Number.isFinite(pips) && pips > 0 && pips <= 500)) {
    return { ok: false, code: "VALIDATION", message: "Stop and target distances must be between 0 and 500 pips." };
  }

  const row = await db.marketReplaySession.findFirst({
    where: { id: input.sessionId, userId: input.userId },
    include: { trades: true },
  });
  if (!row) return { ok: false, code: "NOT_FOUND", message: "That replay session could not be found." };
  if (row.status !== "ACTIVE") return { ok: false, code: "CONFLICT", message: "This session is already complete." };
  const openCount = row.trades.filter((trade) => trade.status === "OPEN").length;
  if (openCount >= MAX_OPEN_TRADES) {
    return { ok: false, code: "CONFLICT", message: "Close the open practice trade before opening another." };
  }

  const candles = sanitizeCandles(row.candles);
  const current = candles[row.cursor];
  if (!current) return { ok: false, code: "CONFLICT", message: "The session snapshot is incomplete." };

  const stopOffset = pipsToPrice(input.stopPips);
  const targetOffset = pipsToPrice(input.targetPips);
  const entry = current.c;
  const stopPrice = input.direction === "LONG" ? entry - stopOffset : entry + stopOffset;
  const targetPrice = input.direction === "LONG" ? entry + targetOffset : entry - targetOffset;

  await db.marketReplayTrade.create({
    data: {
      sessionId: row.id,
      direction: input.direction,
      lots: input.lots.toFixed(2),
      entryIndex: row.cursor,
      entryTime: new Date(current.t),
      entryPrice: toDecimal(entry),
      stopPrice: toDecimal(stopPrice),
      targetPrice: toDecimal(targetPrice),
      status: "OPEN",
    },
  });

  return getReplaySession(input.userId, row.id);
}

export async function stepReplaySession(userId: string, sessionId: string): Promise<ServiceResult<ReplaySessionView>> {
  const row = await db.marketReplaySession.findFirst({
    where: { id: sessionId, userId },
    include: { trades: true },
  });
  if (!row) return { ok: false, code: "NOT_FOUND", message: "That replay session could not be found." };
  if (row.status !== "ACTIVE") return { ok: false, code: "CONFLICT", message: "This session is already complete." };

  const candles = sanitizeCandles(row.candles);
  const nextIndex = row.cursor + 1;
  const next = candles[nextIndex];
  if (!next) return { ok: false, code: "CONFLICT", message: "There are no further bars in this session." };

  const exits: Array<{ id: string; price: number; reason: string; pnl: number }> = [];
  for (const trade of row.trades) {
    if (trade.status !== "OPEN") continue;
    const exit = resolveBarExit(
      {
        direction: trade.direction as PracticeDirection,
        entryPrice: Number(trade.entryPrice),
        stopPrice: toNumber(trade.stopPrice),
        targetPrice: toNumber(trade.targetPrice),
      },
      next,
    );
    if (!exit) continue;
    exits.push({
      id: trade.id,
      price: exit.price,
      reason: exit.reason,
      pnl: pnlCents(trade.direction as PracticeDirection, Number(trade.entryPrice), exit.price, Number(trade.lots)),
    });
  }

  const closedPnl = exits.reduce((sum, exit) => sum + exit.pnl, 0);
  const completed = nextIndex >= candles.length - 1;

  await db.$transaction([
    ...exits.map((exit) =>
      db.marketReplayTrade.update({
        where: { id: exit.id },
        data: {
          exitIndex: nextIndex,
          exitTime: new Date(next.t),
          exitPrice: toDecimal(exit.price),
          exitReason: exit.reason,
          pnlCents: exit.pnl,
          status: "CLOSED",
        },
      }),
    ),
    db.marketReplaySession.update({
      where: { id: row.id },
      data: {
        cursor: nextIndex,
        balanceCents: row.balanceCents + closedPnl,
        status: completed ? "COMPLETED" : "ACTIVE",
      },
    }),
  ]);

  return getReplaySession(userId, row.id);
}

export async function closeReplayTrade(userId: string, sessionId: string): Promise<ServiceResult<ReplaySessionView>> {
  const row = await db.marketReplaySession.findFirst({
    where: { id: sessionId, userId },
    include: { trades: true },
  });
  if (!row) return { ok: false, code: "NOT_FOUND", message: "That replay session could not be found." };
  const open = row.trades.find((trade) => trade.status === "OPEN");
  if (!open) return { ok: false, code: "CONFLICT", message: "There is no open practice trade to close." };

  const candles = sanitizeCandles(row.candles);
  const current = candles[row.cursor];
  if (!current) return { ok: false, code: "CONFLICT", message: "The session snapshot is incomplete." };

  const pnl = pnlCents(open.direction as PracticeDirection, Number(open.entryPrice), current.c, Number(open.lots));
  await db.$transaction([
    db.marketReplayTrade.update({
      where: { id: open.id },
      data: {
        exitIndex: row.cursor,
        exitTime: new Date(current.t),
        exitPrice: toDecimal(current.c),
        exitReason: "MANUAL",
        pnlCents: pnl,
        status: "CLOSED",
      },
    }),
    db.marketReplaySession.update({ where: { id: row.id }, data: { balanceCents: row.balanceCents + pnl } }),
  ]);

  return getReplaySession(userId, row.id);
}
