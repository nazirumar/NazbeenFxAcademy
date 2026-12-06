import type { Candle, PracticeDirection, PredictionDirection } from "@/modules/market-practice/engine";

/** Client-safe views. Future bars are never serialized to the browser. */

export interface PredictionView {
  id: string;
  atIndex: number;
  atTime: string;
  atClose: number;
  direction: PredictionDirection;
  note: string | null;
  outcome: "CORRECT" | "INCORRECT" | "FLAT" | null;
  resolvedClose: number | null;
  resolvedAt: string | null;
}

export interface DrillView {
  id: string;
  symbol: string;
  timeframe: string;
  sourceLabel: string;
  disclaimer: string;
  candles: Candle[];
  cursor: number;
  totalBars: number;
  status: string;
  createdAt: string;
  predictions: PredictionView[];
  stats: { settled: number; correct: number; accuracy: number | null };
  canReveal: boolean;
}

export interface TradeView {
  id: string;
  direction: PracticeDirection;
  lots: number;
  entryIndex: number;
  entryTime: string;
  entryPrice: number;
  stopPrice: number | null;
  targetPrice: number | null;
  exitIndex: number | null;
  exitTime: string | null;
  exitPrice: number | null;
  exitReason: string | null;
  pnlCents: number | null;
  status: string;
}

export interface ReplaySessionView {
  id: string;
  symbol: string;
  timeframe: string;
  sourceLabel: string;
  disclaimer: string;
  candles: Candle[];
  cursor: number;
  totalBars: number;
  balanceCents: number;
  status: string;
  createdAt: string;
  trades: TradeView[];
  openTrade: TradeView | null;
  equityCents: number;
  realizedPnlCents: number;
  canReveal: boolean;
}
