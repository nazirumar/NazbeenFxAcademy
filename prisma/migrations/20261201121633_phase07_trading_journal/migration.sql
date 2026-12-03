-- CreateEnum
CREATE TYPE "TradingAccountType" AS ENUM ('DEMO', 'LIVE');

-- CreateEnum
CREATE TYPE "TradeInstrumentCategory" AS ENUM ('FX_MAJOR', 'FX_MINOR', 'JPY_QUOTE', 'METAL', 'INDEX', 'CRYPTO', 'COMMODITY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "TradeDirection" AS ENUM ('BUY', 'SELL');

-- CreateEnum
CREATE TYPE "TradeStatus" AS ENUM ('OPEN', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PnlMethod" AS ENUM ('JOURNAL_CALCULATED', 'MANUAL_ENTRY');

-- CreateEnum
CREATE TYPE "ScreenshotKind" AS ENUM ('ENTRY', 'EXIT', 'CHART', 'NOTES');

-- CreateEnum
CREATE TYPE "TradingRuleType" AS ENUM ('MAX_RISK_PER_TRADE', 'MAX_TRADES_PER_DAY', 'PREFERRED_SESSIONS', 'REQUIRED_ENTRY_CONFIRMATION', 'MIN_RISK_REWARD', 'DAILY_LOSS_LIMIT');

-- CreateEnum
CREATE TYPE "ReviewPeriodType" AS ENUM ('WEEKLY', 'MONTHLY');

-- CreateTable
CREATE TABLE "trading_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brokerName" TEXT,
    "accountType" "TradingAccountType" NOT NULL DEFAULT 'DEMO',
    "baseCurrency" CHAR(3) NOT NULL,
    "initialBalance" BIGINT NOT NULL,
    "startingDate" TIMESTAMP(3),
    "notes" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trading_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trading_strategies" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "approach" TEXT,
    "instruments" TEXT[],
    "sessions" TEXT[],
    "timeframes" TEXT[],
    "riskRules" TEXT,
    "entryCriteria" TEXT,
    "exitCriteria" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trading_strategies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trading_setups" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "strategyId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trading_setups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_trades" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "symbol" TEXT NOT NULL,
    "instrumentCategory" "TradeInstrumentCategory" NOT NULL DEFAULT 'FX_MAJOR',
    "direction" "TradeDirection" NOT NULL,
    "status" "TradeStatus" NOT NULL DEFAULT 'OPEN',
    "strategyId" TEXT,
    "setupId" TEXT,
    "tags" TEXT[],
    "entryPrice" DECIMAL(18,8) NOT NULL,
    "exitPrice" DECIMAL(18,8),
    "stopLossPrice" DECIMAL(18,8),
    "takeProfitPrice" DECIMAL(18,8),
    "lotSize" DECIMAL(18,4),
    "contractSize" DECIMAL(18,4),
    "pipSize" DECIMAL(12,8),
    "positionUnits" BIGINT,
    "accountCurrency" CHAR(3) NOT NULL,
    "plannedRiskMinor" BIGINT,
    "plannedRiskPercent" DECIMAL(7,4),
    "grossPnlMinor" BIGINT,
    "commissionMinor" BIGINT,
    "swapMinor" BIGINT,
    "feesMinor" BIGINT,
    "netPnlMinor" BIGINT,
    "pnlMethod" "PnlMethod" NOT NULL DEFAULT 'MANUAL_ENTRY',
    "conversionRate" DECIMAL(18,8),
    "rMultiple" DECIMAL(10,4),
    "openAt" TIMESTAMP(3) NOT NULL,
    "closeAt" TIMESTAMP(3),
    "entryTimeframe" TEXT,
    "higherTimeframe" TEXT,
    "session" TEXT,
    "entryReasoning" TEXT,
    "exitReasoning" TEXT,
    "managementNotes" TEXT,
    "emotionsBefore" TEXT,
    "emotionsDuring" TEXT,
    "emotionsAfter" TEXT,
    "disciplineRating" INTEGER,
    "lessonsLearned" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_trades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_screenshots" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ScreenshotKind" NOT NULL DEFAULT 'CHART',
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "originalName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trade_screenshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trading_mistakes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trading_mistakes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_mistake_logs" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trade_mistake_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trading_rules" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ruleType" "TradingRuleType" NOT NULL,
    "value" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trading_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trade_reviews" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "periodType" "ReviewPeriodType" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "tradesReviewed" INTEGER NOT NULL DEFAULT 0,
    "bestDecisions" TEXT,
    "poorDecisions" TEXT,
    "repeatedMistakes" TEXT,
    "lessonsLearned" TEXT,
    "strategyObservations" TEXT,
    "improvementGoals" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trade_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_preferences" (
    "userId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "defaultAccountId" TEXT,
    "defaultRiskPercent" DECIMAL(7,4),
    "defaultSession" TEXT,
    "defaultEntryTimeframe" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_preferences_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "trading_accounts_userId_archived_idx" ON "trading_accounts"("userId", "archived");

-- CreateIndex
CREATE INDEX "trading_strategies_userId_idx" ON "trading_strategies"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "trading_strategies_userId_name_key" ON "trading_strategies"("userId", "name");

-- CreateIndex
CREATE INDEX "trading_setups_userId_idx" ON "trading_setups"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "trading_setups_userId_name_key" ON "trading_setups"("userId", "name");

-- CreateIndex
CREATE INDEX "journal_trades_userId_status_idx" ON "journal_trades"("userId", "status");

-- CreateIndex
CREATE INDEX "journal_trades_userId_closeAt_idx" ON "journal_trades"("userId", "closeAt");

-- CreateIndex
CREATE INDEX "journal_trades_userId_accountId_idx" ON "journal_trades"("userId", "accountId");

-- CreateIndex
CREATE INDEX "journal_trades_userId_symbol_idx" ON "journal_trades"("userId", "symbol");

-- CreateIndex
CREATE INDEX "journal_trades_userId_strategyId_idx" ON "journal_trades"("userId", "strategyId");

-- CreateIndex
CREATE UNIQUE INDEX "trade_screenshots_storageKey_key" ON "trade_screenshots"("storageKey");

-- CreateIndex
CREATE INDEX "trade_screenshots_userId_idx" ON "trade_screenshots"("userId");

-- CreateIndex
CREATE INDEX "trade_screenshots_tradeId_idx" ON "trade_screenshots"("tradeId");

-- CreateIndex
CREATE INDEX "trading_mistakes_userId_idx" ON "trading_mistakes"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "trading_mistakes_userId_label_key" ON "trading_mistakes"("userId", "label");

-- CreateIndex
CREATE INDEX "trade_mistake_logs_userId_label_idx" ON "trade_mistake_logs"("userId", "label");

-- CreateIndex
CREATE INDEX "trade_mistake_logs_tradeId_idx" ON "trade_mistake_logs"("tradeId");

-- CreateIndex
CREATE UNIQUE INDEX "trading_rules_userId_ruleType_key" ON "trading_rules"("userId", "ruleType");

-- CreateIndex
CREATE INDEX "trade_reviews_userId_periodStart_idx" ON "trade_reviews"("userId", "periodStart");

-- AddForeignKey
ALTER TABLE "trading_accounts" ADD CONSTRAINT "trading_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_strategies" ADD CONSTRAINT "trading_strategies_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_setups" ADD CONSTRAINT "trading_setups_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_setups" ADD CONSTRAINT "trading_setups_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "trading_strategies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_trades" ADD CONSTRAINT "journal_trades_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_trades" ADD CONSTRAINT "journal_trades_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "trading_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_trades" ADD CONSTRAINT "journal_trades_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "trading_strategies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_trades" ADD CONSTRAINT "journal_trades_setupId_fkey" FOREIGN KEY ("setupId") REFERENCES "trading_setups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_screenshots" ADD CONSTRAINT "trade_screenshots_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "journal_trades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_mistakes" ADD CONSTRAINT "trading_mistakes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_mistake_logs" ADD CONSTRAINT "trade_mistake_logs_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "journal_trades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_rules" ADD CONSTRAINT "trading_rules_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_reviews" ADD CONSTRAINT "trade_reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trade_reviews" ADD CONSTRAINT "trade_reviews_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "trading_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_preferences" ADD CONSTRAINT "journal_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
