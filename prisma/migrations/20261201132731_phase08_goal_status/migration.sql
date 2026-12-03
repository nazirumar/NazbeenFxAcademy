/*
  Warnings:

  - The `status` column on the `ai_journal_goals` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "AIPlanStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "ai_journal_goals" ADD COLUMN     "completedAt" TIMESTAMP(3),
DROP COLUMN "status",
ADD COLUMN     "status" "AIPlanStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateIndex
CREATE INDEX "ai_journal_goals_userId_status_idx" ON "ai_journal_goals"("userId", "status");
