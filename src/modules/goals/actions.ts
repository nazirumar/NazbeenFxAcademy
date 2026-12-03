"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { createGoal, deleteGoal, updateGoal } from "@/modules/goals/service";
import type { FormState } from "@/types/actions";

/**
 * Learning-goal server actions. Every action re-resolves the session user and
 * scopes the mutation to that id — cross-user goal access is impossible.
 */

function formDataToGoalInput(formData: FormData): Record<string, unknown> {
  const targetMinutes = formData.get("targetMinutesPerDay");
  const targetDate = formData.get("targetDate");
  return {
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    targetMinutesPerDay: targetMinutes ? Number(targetMinutes) : undefined,
    targetDate: targetDate ? targetDate : undefined,
  };
}

export async function createGoalAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/goals");
  const result = await createGoal(user.id, formDataToGoalInput(formData));

  if (!result.ok) return { status: "error", message: result.error.message, fieldErrors: result.error.fields };

  revalidatePath("/dashboard/goals");
  revalidatePath("/dashboard");
  return { status: "success", message: `Goal created: ${result.data.title}` };
}

export async function updateGoalAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/goals");
  const goalId = String(formData.get("goalId") ?? "");
  const intent = String(formData.get("intent") ?? "save");

  let input: Record<string, unknown>;
  if (intent === "complete") {
    input = { status: "COMPLETED" };
  } else if (intent === "reopen") {
    input = { status: "ACTIVE" };
  } else if (intent === "archive") {
    input = { status: "ARCHIVED" };
  } else {
    input = formDataToGoalInput(formData);
  }

  const result = await updateGoal(user.id, goalId, input);
  if (!result.ok) return { status: "error", message: result.error.message, fieldErrors: result.error.fields };

  revalidatePath("/dashboard/goals");
  revalidatePath("/dashboard");
  return { status: "success", message: `Goal updated: ${result.data.title}` };
}

export async function deleteGoalAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/goals");
  const goalId = String(formData.get("goalId") ?? "");

  const result = await deleteGoal(user.id, goalId);
  if (!result.ok) return { status: "error", message: result.error.message };

  revalidatePath("/dashboard/goals");
  revalidatePath("/dashboard");
  return { status: "success", message: "Goal deleted." };
}
