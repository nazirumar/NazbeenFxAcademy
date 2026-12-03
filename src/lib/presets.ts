import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { positionSizeInputSchema } from "@/modules/tools/position-size";
import { pipCalculatorInputSchema } from "@/modules/tools/pip-calculator";
import { riskRewardInputSchema } from "@/modules/tools/risk-reward";
import { fail, ok, type ApiResult } from "@/types/api";

/**
 * Saved calculator presets — ownership enforced on EVERY operation. Settings
 * are validated against the calculator's own zod schema (shape-only; presets
 * never contain credentials or broker passwords, and no secrets are accepted).
 */

export const CALCULATOR_TYPES = ["POSITION_SIZE", "PIP_CALCULATOR", "RISK_REWARD"] as const;
export type CalculatorType = (typeof CALCULATOR_TYPES)[number];

const presetSchemaMap: Record<CalculatorType, z.ZodTypeAny> = {
  POSITION_SIZE: positionSizeInputSchema,
  PIP_CALCULATOR: pipCalculatorInputSchema,
  RISK_REWARD: riskRewardInputSchema,
};

export const presetCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  calculatorType: z.enum(CALCULATOR_TYPES),
  settings: z.record(z.string(), z.unknown()),
});

export const presetUpdateSchema = presetCreateSchema.partial({ name: true, settings: true }).extend({
  calculatorType: z.enum(CALCULATOR_TYPES).optional(),
});

function validateSettings(calculatorType: CalculatorType, settings: unknown): ApiResult<null> {
  const parsed = presetSchemaMap[calculatorType].safeParse(settings);
  if (!parsed.success) {
    return fail("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid settings for this calculator.");
  }
  return ok(null);
}

export async function listPresets(userId: string, calculatorType?: CalculatorType) {
  return db.savedCalculatorPreset.findMany({
    where: { userId, ...(calculatorType ? { calculatorType } : {}) },
    orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, calculatorType: true, settings: true, createdAt: true, updatedAt: true },
  });
}

export async function createPreset(
  userId: string,
  input: z.infer<typeof presetCreateSchema>,
): Promise<ApiResult<{ id: string }>> {
  const settingsCheck = validateSettings(input.calculatorType, input.settings);
  if (!settingsCheck.ok) return settingsCheck;
  const clash = await db.savedCalculatorPreset.findUnique({
    where: { userId_calculatorType_name: { userId, calculatorType: input.calculatorType, name: input.name } },
    select: { id: true },
  });
  if (clash) return fail("CONFLICT", "A preset with that name already exists for this calculator.");
  const preset = await db.savedCalculatorPreset.create({
    data: { userId, name: input.name, calculatorType: input.calculatorType, settings: JSON.parse(JSON.stringify(input.settings)) as Prisma.InputJsonValue },
    select: { id: true },
  });
  return ok(preset);
}

export async function getOwnedPreset(userId: string, presetId: string) {
  // Ownership first: a preset owned by someone else is indistinguishable
  // from a missing one (no existence oracle, no IDOR).
  return db.savedCalculatorPreset.findFirst({
    where: { id: presetId, userId },
    select: { id: true, name: true, calculatorType: true, settings: true, createdAt: true, updatedAt: true },
  });
}

export async function updatePreset(
  userId: string,
  presetId: string,
  input: z.infer<typeof presetUpdateSchema>,
): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedPreset(userId, presetId);
  if (!owned) return fail("NOT_FOUND", "Preset not found.");
  const calculatorType = (input.calculatorType ?? owned.calculatorType) as CalculatorType;
  if (input.settings !== undefined) {
    const settingsCheck = validateSettings(calculatorType, input.settings);
    if (!settingsCheck.ok) return settingsCheck;
  }
  const name = input.name ?? owned.name;
  const clash = await db.savedCalculatorPreset.findFirst({
    where: { userId, calculatorType, name, id: { not: presetId } },
    select: { id: true },
  });
  if (clash) return fail("CONFLICT", "A preset with that name already exists for this calculator.");
  await db.savedCalculatorPreset.update({
    where: { id: presetId },
    data: {
      ...(input.name !== undefined ? { name } : {}),
      ...(input.settings !== undefined
        ? { settings: JSON.parse(JSON.stringify(input.settings)) as Prisma.InputJsonValue, calculatorType }
        : {}),
    },
    select: { id: true },
  });
  return ok({ id: presetId });
}

export async function deletePreset(userId: string, presetId: string): Promise<ApiResult<{ id: string }>> {
  const owned = await getOwnedPreset(userId, presetId);
  if (!owned) return fail("NOT_FOUND", "Preset not found.");
  await db.savedCalculatorPreset.delete({ where: { id: presetId }, select: { id: true } });
  return ok({ id: presetId });
}
