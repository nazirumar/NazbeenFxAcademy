-- Phase 18: shared fixed-window rate limiting.
--
-- Counters previously lived in an in-memory Map, so on serverless every
-- instance kept its own buckets (limits multiplied and reset on cold start).
-- One row per limiter key + window start lets all instances share a count.

-- CreateTable
CREATE TABLE "rate_limit_buckets" (
    "key" TEXT NOT NULL,
    "windowStart" BIGINT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("key", "windowStart")
);

-- CreateIndex
CREATE INDEX "rate_limit_buckets_expiresAt_idx" ON "rate_limit_buckets"("expiresAt");
