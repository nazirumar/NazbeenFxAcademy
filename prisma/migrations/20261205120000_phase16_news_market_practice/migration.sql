-- Phase 16 — high-impact EUR/USD news store + historical market practice.
-- Additive only: the phase15 raw-SQL indexes are intentionally untouched.

-- CreateEnum
CREATE TYPE "EconomicNewsSource" AS ENUM ('MYFXBOOK', 'FOREXFACTORY');

-- CreateEnum
CREATE TYPE "EconomicNewsImpact" AS ENUM ('HIGH', 'MEDIUM', 'LOW', 'UNKNOWN');

-- CreateTable
CREATE TABLE "economic_news_events" (
    "id" TEXT NOT NULL,
    "source" "EconomicNewsSource" NOT NULL,
    "externalKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "impact" "EconomicNewsImpact" NOT NULL DEFAULT 'HIGH',
    "eventAt" TIMESTAMP(3) NOT NULL,
    "sourceTimezone" TEXT NOT NULL DEFAULT 'UTC',
    "previous" TEXT,
    "forecast" TEXT,
    "actual" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "economic_news_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "economic_news_syncs" (
    "id" TEXT NOT NULL,
    "source" "EconomicNewsSource" NOT NULL,
    "status" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3) NOT NULL,
    "eventsFound" INTEGER NOT NULL DEFAULT 0,
    "eventsSaved" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "economic_news_syncs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_lab_drills" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT 'EURUSD',
    "timeframe" TEXT NOT NULL DEFAULT '1h',
    "source" TEXT NOT NULL DEFAULT 'yahoo',
    "candles" JSONB NOT NULL,
    "cursor" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_lab_drills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_lab_predictions" (
    "id" TEXT NOT NULL,
    "drillId" TEXT NOT NULL,
    "atIndex" INTEGER NOT NULL,
    "atTime" TIMESTAMP(3) NOT NULL,
    "atClose" DECIMAL(18,8) NOT NULL,
    "direction" TEXT NOT NULL,
    "note" TEXT,
    "outcome" TEXT,
    "resolvedClose" DECIMAL(18,8),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_lab_predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_replay_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT 'EURUSD',
    "timeframe" TEXT NOT NULL DEFAULT '1h',
    "source" TEXT NOT NULL DEFAULT 'yahoo',
    "candles" JSONB NOT NULL,
    "cursor" INTEGER NOT NULL DEFAULT 0,
    "balanceCents" INTEGER NOT NULL DEFAULT 1000000,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "market_replay_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_replay_trades" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "lots" DECIMAL(10,2) NOT NULL,
    "entryIndex" INTEGER NOT NULL,
    "entryTime" TIMESTAMP(3) NOT NULL,
    "entryPrice" DECIMAL(18,8) NOT NULL,
    "stopPrice" DECIMAL(18,8),
    "targetPrice" DECIMAL(18,8),
    "exitIndex" INTEGER,
    "exitTime" TIMESTAMP(3),
    "exitPrice" DECIMAL(18,8),
    "exitReason" TEXT,
    "pnlCents" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_replay_trades_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "economic_news_events_externalKey_key" ON "economic_news_events"("externalKey");

-- CreateIndex
CREATE INDEX "economic_news_events_eventAt_idx" ON "economic_news_events"("eventAt");

-- CreateIndex
CREATE INDEX "economic_news_events_currency_eventAt_idx" ON "economic_news_events"("currency", "eventAt");

-- CreateIndex
CREATE INDEX "economic_news_syncs_source_startedAt_idx" ON "economic_news_syncs"("source", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "market_lab_drills_userId_createdAt_idx" ON "market_lab_drills"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "market_lab_predictions_drillId_idx" ON "market_lab_predictions"("drillId");

-- CreateIndex
CREATE UNIQUE INDEX "market_lab_predictions_drillId_atIndex_key" ON "market_lab_predictions"("drillId", "atIndex");

-- CreateIndex
CREATE INDEX "market_replay_sessions_userId_createdAt_idx" ON "market_replay_sessions"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "market_replay_trades_sessionId_idx" ON "market_replay_trades"("sessionId");

-- AddForeignKey
ALTER TABLE "market_lab_drills" ADD CONSTRAINT "market_lab_drills_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_lab_predictions" ADD CONSTRAINT "market_lab_predictions_drillId_fkey" FOREIGN KEY ("drillId") REFERENCES "market_lab_drills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_replay_sessions" ADD CONSTRAINT "market_replay_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_replay_trades" ADD CONSTRAINT "market_replay_trades_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "market_replay_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
