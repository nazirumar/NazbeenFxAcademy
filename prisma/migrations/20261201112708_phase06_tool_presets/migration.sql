-- CreateTable
CREATE TABLE "saved_calculator_presets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "calculatorType" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_calculator_presets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_calculator_presets_userId_idx" ON "saved_calculator_presets"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "saved_calculator_presets_userId_calculatorType_name_key" ON "saved_calculator_presets"("userId", "calculatorType", "name");

-- AddForeignKey
ALTER TABLE "saved_calculator_presets" ADD CONSTRAINT "saved_calculator_presets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
