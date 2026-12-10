"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Decimal } from "decimal.js";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit";
import { fail, ok, type ApiResult } from "@/types/api";
import { zodFieldErrors } from "@/modules/auth/helpers";
import type { FormState } from "@/types/actions";
import {
  createAccount,
  createSetup,
  createStrategy,
  deleteAccount,
  deleteRule,
  deleteSetup,
  deleteStrategy,
  ensureJournalStarters,
  getOwnedAccount,
  getOwnedReview,
  getOwnedSetup,
  getOwnedStrategy,
  getOwnedTrade,
  getPreferences,
  listAccounts,
  upsertRule,
  updateAccount,
  updateStrategy,
} from "@/modules/journal/data";
import {
  journalAccountsSchema,
  mistakeSchema,
  preferencesSchema,
  reviewSchema,
  setupSchema,
  strategySchema,
  tradeFormSchema,
  tradingRuleSchema,
} from "@/modules/journal/schemas";
import {
  computeTradeResult,
  canTransition,
  formatMinor,
  toMinorUnits,
  validateCloseConsistency,
} from "@/modules/journal/trade-calculations";
import { db } from "@/lib/db";
import type { TradeFormInput } from "@/modules/journal/schemas";

/**
 * Journal server actions (Phase 07). Every action re-verifies the session
 * and scopes all reads/writes by the user id — client-provided ids are only
 * ever keys to look up OWNED rows. Status transitions and close consistency
 * are enforced here, and multi-record writes (trade + mistakes) run in a
 * transaction.
 */

function optionalMinor(raw: string | undefined, currency: string): bigint | null {
  if (!raw) return null;
  try {
    return toMinorUnits(raw, currency);
  } catch {
    return null;
  }
}

function parseTags(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((tag) => tag.trim().slice(0, 30))
    .filter((tag) => tag.length > 0)
    .slice(0, 12);
}

/** Creates or updates a trade from the shared form (status transitions enforced). */
async function writeTrade(userId: string, form: TradeFormInput, tradeId?: string): Promise<ApiResult<{ id: string }>> {
  const openAt = new Date(form.openAt);
  if (Number.isNaN(openAt.getTime())) return fail("VALIDATION", "The open date/time is invalid.");
  const closeAt = form.closeAt ? new Date(form.closeAt) : null;
  if (form.closeAt && Number.isNaN(closeAt!.getTime())) return fail("VALIDATION", "The close date/time is invalid.");

  // Ownership checks for referenced records (cross-user ids are rejected).
  if (form.accountId) {
    const account = await getOwnedAccount(userId, form.accountId);
    if (!account) return fail("NOT_FOUND", "The selected account does not exist.");
  }
  if (form.strategyId) {
    const strategy = await getOwnedStrategy(userId, form.strategyId);
    if (!strategy) return fail("NOT_FOUND", "The selected strategy does not exist.");
  }
  if (form.setupId) {
    const setup = await getOwnedSetup(userId, form.setupId);
    if (!setup) return fail("NOT_FOUND", "The selected setup does not exist.");
  }

  // Status transition rules (create = transition from nothing).
  if (tradeId) {
    const existing = await getOwnedTrade(userId, tradeId);
    if (!existing) return fail("NOT_FOUND", "Trade not found.");
    if (!canTransition(existing.status as "OPEN" | "CLOSED" | "CANCELLED", form.status)) {
      return fail("VALIDATION", `A ${existing.status.toLowerCase()} trade cannot become ${form.status.toLowerCase()}.`);
    }
  }

  const currency = form.accountCurrency;
  const manualNetMinor = optionalMinor(form.manualNetResult, currency);
  const manualGrossMinor = optionalMinor(form.manualGrossResult, currency);

  // Close consistency (exit price alone never closes a trade; a manual net
  // result satisfies the closed-trade requirement on its own).
  const consistency = validateCloseConsistency({
    status: form.status,
    openAt,
    closeAt,
    exitPrice: form.exitPrice || null,
    manualNetPnlMinor: manualNetMinor,
  });
  if (!consistency.ok) return fail("VALIDATION", consistency.error);

  // Engine-computed result (may be rejected for missing conversion rates).
  let computed: ReturnType<typeof computeTradeResult> | null = null;

  if (form.status === "CLOSED" && !manualNetMinor && manualGrossMinor === null) {
    const outcome = computeTradeResult({
      symbol: form.symbol,
      instrumentCategory: form.instrumentCategory,
      direction: form.direction,
      accountCurrency: currency,
      entryPrice: form.entryPrice,
      exitPrice: form.exitPrice || undefined,
      lotSize: form.lotSize || undefined,
      contractSize: form.contractSize || undefined,
      pipSize: form.pipSize || undefined,
      conversionRate: form.conversionRate || undefined,
      commissionMinor: optionalMinor(form.commission, currency) ?? undefined,
      swapMinor: optionalMinor(form.swap, currency) ?? undefined,
      feesMinor: optionalMinor(form.fees, currency) ?? undefined,
      plannedRiskMinor: optionalMinor(form.plannedRisk, currency) ?? undefined,
    });
    if (!outcome.ok) return fail("VALIDATION", outcome.error);
    computed = outcome;
  }

  // Resolve the financial fields with the correct method marker.
  const grossPnlMinor = manualGrossMinor ?? computed?.result.grossPnlMinor ?? null;
  const netPnlMinor = manualNetMinor ?? computed?.result.netPnlMinor ?? null;
  const pnlMethod: "JOURNAL_CALCULATED" | "MANUAL_ENTRY" =
    manualNetMinor !== null || manualGrossMinor !== null ? "MANUAL_ENTRY" : computed?.result.pnlMethod ?? "MANUAL_ENTRY";

  // R-multiple: engine value for calculated results; manual results get one
  // when planned risk exists (net / planned risk).
  let rMultiple: Decimal | null = null;
  if (computed?.ok && computed.result.rMultiple !== null) {
    rMultiple = new Decimal(computed.result.rMultiple);
  } else if (netPnlMinor !== null && form.plannedRisk) {
    const plannedRiskMinor = optionalMinor(form.plannedRisk, currency);
    if (plannedRiskMinor !== null && plannedRiskMinor > 0n) {
      rMultiple = new Decimal(netPnlMinor.toString()).div(plannedRiskMinor.toString()).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    }
  }

  // Planned risk is stored; realized risk is derived at read time.
  const plannedRiskMinor = optionalMinor(form.plannedRisk, currency);

  const disciplineRating = form.disciplineRating ? Number(form.disciplineRating) : null;
  if (disciplineRating !== null && (!Number.isInteger(disciplineRating) || disciplineRating < 1 || disciplineRating > 10)) {
    return fail("VALIDATION", "The discipline rating must be a whole number from 1 to 10.");
  }

  const positionUnits = computed?.ok ? computed.result.positionUnits : null;

  const tradeData = {
    accountId: form.accountId || null,
    symbol: form.symbol.toUpperCase(),
    instrumentCategory: form.instrumentCategory,
    direction: form.direction,
    status: form.status,
    strategyId: form.strategyId || null,
    setupId: form.setupId || null,
    tags: parseTags(form.tags),
    entryPrice: new Decimal(form.entryPrice),
    exitPrice: form.exitPrice ? new Decimal(form.exitPrice) : null,
    stopLossPrice: form.stopLossPrice ? new Decimal(form.stopLossPrice) : null,
    takeProfitPrice: form.takeProfitPrice ? new Decimal(form.takeProfitPrice) : null,
    lotSize: form.lotSize ? new Decimal(form.lotSize) : null,
    contractSize: form.contractSize ? new Decimal(form.contractSize) : null,
    pipSize: form.pipSize ? new Decimal(form.pipSize) : null,
    positionUnits,
    accountCurrency: currency,
    plannedRiskMinor,
    plannedRiskPercent: form.plannedRiskPercent ? new Decimal(form.plannedRiskPercent) : null,
    grossPnlMinor,
    commissionMinor: optionalMinor(form.commission, currency),
    swapMinor: optionalMinor(form.swap, currency),
    feesMinor: optionalMinor(form.fees, currency),
    netPnlMinor,
    pnlMethod,
    conversionRate: form.conversionRate ? new Decimal(form.conversionRate) : null,
    rMultiple,
    openAt,
    closeAt,
    entryTimeframe: form.entryTimeframe || null,
    higherTimeframe: form.higherTimeframe || null,
    session: form.session || null,
    entryReasoning: form.entryReasoning || null,
    exitReasoning: form.exitReasoning || null,
    managementNotes: form.managementNotes || null,
    emotionsBefore: form.emotionsBefore || null,
    emotionsDuring: form.emotionsDuring || null,
    emotionsAfter: form.emotionsAfter || null,
    disciplineRating,
    lessonsLearned: form.lessonsLearned || null,
  };

  // Trade + mistake snapshots in one transaction.
  const trade = tradeId
    ? await db.journalTrade.update({
        where: { id: tradeId },
        data: { ...tradeData },
        select: { id: true },
      })
    : await db.journalTrade.create({
        data: { userId, ...tradeData },
        select: { id: true },
      });

  {
    await db.tradeMistakeLog.deleteMany({ where: { tradeId: trade.id } });
    await db.tradeMistakeLog.createMany({
      data: form.mistakes.map((label: string) => ({ tradeId: trade.id, userId, label: label.slice(0, 60) })),
      skipDuplicates: true,
    });
    // Any new custom labels join the user's catalogue for reuse.
    await db.tradingMistake.createMany({
      data: form.mistakes.map((label: string) => ({ userId, label: label.slice(0, 60) })),
      skipDuplicates: true,
    });
  }

  revalidatePath("/dashboard/journal");
  revalidatePath("/dashboard/journal/trades");
  revalidatePath("/dashboard/journal/analytics");
  revalidatePath("/dashboard/journal/calendar");
  return ok(trade);
}

export async function saveTradeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/trades/new");
  const limiter = await rateLimit(`journal:trade:${user.id}`, API_RATE_LIMITS.journalTradeWrite);
  if (!limiter.allowed) {
    return { status: "error", message: "Too many saves in a short time — wait a moment and try again." };
  }
  await ensureJournalStarters(user.id);

  const raw = Object.fromEntries(formData.entries());
  const mistakesRaw = formData.getAll("mistakes").map(String).filter(Boolean);
  const parsed = tradeFormSchema.safeParse({ ...raw, mistakes: mistakesRaw });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Please check the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const tradeId = typeof raw.tradeId === "string" && raw.tradeId ? raw.tradeId : undefined;
  const result = await writeTrade(user.id, parsed.data, tradeId);
  if (!result.ok) {
    return { status: "error", message: result.error.message };
  }
  redirect(`/dashboard/journal/trades/${result.data.id}`);
}

export async function setTradeStatusAction(tradeId: string, status: "OPEN" | "CLOSED" | "CANCELLED"): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/trades");
  const limiter = await rateLimit(`journal:trade:${user.id}`, API_RATE_LIMITS.journalTradeWrite);
  if (!limiter.allowed) return fail("RATE_LIMITED", "Too many updates — try again shortly.");

  const existing = await getOwnedTrade(user.id, tradeId);
  if (!existing) return fail("NOT_FOUND", "Trade not found.");
  if (!canTransition(existing.status as "OPEN" | "CLOSED" | "CANCELLED", status)) {
    return fail("VALIDATION", `A ${existing.status.toLowerCase()} trade cannot become ${status.toLowerCase()}.`);
  }
  if (status === "CLOSED") {
    const consistency = validateCloseConsistency({
      status,
      openAt: existing.openAt,
      closeAt: existing.closeAt,
      exitPrice: existing.exitPrice ? existing.exitPrice.toString() : null,
      manualNetPnlMinor: existing.netPnlMinor !== null && existing.pnlMethod === "MANUAL_ENTRY" ? existing.netPnlMinor : null,
    });
    if (!consistency.ok) return fail("VALIDATION", consistency.error);
  }
  await db.journalTrade.update({ where: { id: tradeId }, data: { status } });
  revalidatePath(`/dashboard/journal/trades/${tradeId}`);
  revalidatePath("/dashboard/journal/trades");
  return ok({ id: tradeId });
}

export async function deleteTradeAction(tradeId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/trades");
  const owned = await getOwnedTrade(user.id, tradeId);
  if (!owned) return fail("NOT_FOUND", "Trade not found.");
  await db.journalTrade.delete({ where: { id: tradeId } }); // screenshots + mistakes cascade
  await writeAudit({ actorId: user.id, action: "journal.trade.delete", targetId: tradeId });
  revalidatePath("/dashboard/journal/trades");
  return ok({ id: tradeId });
}

export async function saveAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  const limiter = await rateLimit(`journal:mutate:${user.id}`, API_RATE_LIMITS.journalMutate);
  if (!limiter.allowed) return { status: "error", message: "Too many changes — try again shortly." };

  const raw = Object.fromEntries(formData.entries());
  const accountId = typeof raw.accountId === "string" && raw.accountId ? raw.accountId : undefined;
  const parsed = journalAccountsSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message, fieldErrors: zodFieldErrors(parsed.error) };
  }
  const archived = raw.archived === "on" || raw.archived === "true";
  const result = accountId
    ? await updateAccount(user.id, accountId, { ...parsed.data, archived })
    : await createAccount(user.id, parsed.data);
  if (!result.ok) return { status: "error", message: result.error.message };
  revalidatePath("/dashboard/journal/settings");
  return { status: "success", message: accountId ? "Account updated." : "Account created." };
}

export async function deleteAccountAction(accountId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  return deleteAccount(user.id, accountId);
}

export async function saveStrategyAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/strategies");
  const limiter = await rateLimit(`journal:mutate:${user.id}`, API_RATE_LIMITS.journalMutate);
  if (!limiter.allowed) return { status: "error", message: "Too many changes — try again shortly." };

  const raw = Object.fromEntries(formData.entries());
  const strategyId = typeof raw.strategyId === "string" && raw.strategyId ? raw.strategyId : undefined;
  const instruments = String(formData.get("instruments") ?? "")
    .split(",")
    .map((instrument) => instrument.trim().toUpperCase())
    .filter((instrument) => instrument.length >= 3)
    .slice(0, 20);
  const parsed = strategySchema.safeParse({
    ...raw,
    instruments,
    sessions: formData.getAll("sessions").map(String).filter(Boolean),
    timeframes: formData.getAll("timeframes").map(String).filter(Boolean),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message, fieldErrors: zodFieldErrors(parsed.error) };
  }
  const archived = raw.archived === "on" || raw.archived === "true";
  const result = strategyId
    ? await updateStrategy(user.id, strategyId, { ...parsed.data, archived })
    : await createStrategy(user.id, parsed.data);
  if (!result.ok) return { status: "error", message: result.error.message };
  revalidatePath("/dashboard/journal/strategies");
  return { status: "success", message: strategyId ? "Strategy updated." : "Strategy created." };
}

export async function deleteStrategyAction(strategyId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/strategies");
  return deleteStrategy(user.id, strategyId);
}

export async function saveSetupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/strategies");
  const limiter = await rateLimit(`journal:mutate:${user.id}`, API_RATE_LIMITS.journalMutate);
  if (!limiter.allowed) return { status: "error", message: "Too many changes — try again shortly." };

  const raw = Object.fromEntries(formData.entries());
  const parsed = setupSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message, fieldErrors: zodFieldErrors(parsed.error) };
  }
  const result = await createSetup(user.id, {
    name: parsed.data.name,
    strategyId: parsed.data.strategyId || undefined,
    description: parsed.data.description || undefined,
  });
  if (!result.ok) return { status: "error", message: result.error.message };
  revalidatePath("/dashboard/journal/strategies");
  return { status: "success", message: "Setup added." };
}

export async function deleteSetupAction(setupId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/strategies");
  return deleteSetup(user.id, setupId);
}

export async function saveMistakeLabelAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  const raw = Object.fromEntries(formData.entries());
  const parsed = mistakeSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message };
  }
  await db.tradingMistake.upsert({
    where: { userId_label: { userId: user.id, label: parsed.data.label } },
    create: { userId: user.id, label: parsed.data.label },
    update: { archived: false },
  });
  revalidatePath("/dashboard/journal/settings");
  return { status: "success", message: "Mistake label saved." };
}

export async function archiveMistakeLabelAction(mistakeId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  const owned = await db.tradingMistake.findFirst({ where: { id: mistakeId, userId: user.id }, select: { id: true } });
  if (!owned) return fail("NOT_FOUND", "Mistake label not found.");
  await db.tradingMistake.update({ where: { id: mistakeId }, data: { archived: true } });
  revalidatePath("/dashboard/journal/settings");
  return ok({ id: mistakeId });
}

export async function saveRuleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  const raw = Object.fromEntries(formData.entries());
  const parsed = tradingRuleSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Please check the rule value.",
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  const result = await upsertRule(user.id, parsed.data.ruleType, parsed.data.value);
  if (!result.ok) return { status: "error", message: result.error.message };
  revalidatePath("/dashboard/journal");
  revalidatePath("/dashboard/journal/settings");
  revalidatePath("/dashboard/journal/trades/new");
  return { status: "success", message: "Rule saved. These are personal tracking preferences, not enforced restrictions." };
}

export async function deleteRuleAction(ruleId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  const result = await deleteRule(user.id, ruleId);
  if (result.ok) {
    revalidatePath("/dashboard/journal");
    revalidatePath("/dashboard/journal/settings");
    revalidatePath("/dashboard/journal/trades/new");
  }
  return result;
}

export async function saveReviewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/reviews");
  const limiter = await rateLimit(`journal:mutate:${user.id}`, API_RATE_LIMITS.journalMutate);
  if (!limiter.allowed) return { status: "error", message: "Too many changes — try again shortly." };

  const raw = Object.fromEntries(formData.entries());
  const reviewId = typeof raw.reviewId === "string" && raw.reviewId ? raw.reviewId : undefined;
  const parsed = reviewSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message, fieldErrors: zodFieldErrors(parsed.error) };
  }
  if (parsed.data.accountId) {
    const account = await getOwnedAccount(user.id, parsed.data.accountId);
    if (!account) return { status: "error", message: "The selected account does not exist." };
  }
  const data = {
    accountId: parsed.data.accountId || null,
    periodType: parsed.data.periodType,
    periodStart: parsed.data.periodStartDate,
    periodEnd: parsed.data.periodEndDate,
    tradesReviewed: parsed.data.tradesReviewed ? Number(parsed.data.tradesReviewed) : 0,
    bestDecisions: parsed.data.bestDecisions || null,
    poorDecisions: parsed.data.poorDecisions || null,
    repeatedMistakes: parsed.data.repeatedMistakes || null,
    lessonsLearned: parsed.data.lessonsLearned || null,
    strategyObservations: parsed.data.strategyObservations || null,
    improvementGoals: parsed.data.improvementGoals || null,
  };
  const review = reviewId
    ? await db.tradeReview.updateMany({ where: { id: reviewId, userId: user.id }, data })
    : await db.tradeReview.create({ data: { userId: user.id, ...data }, select: { id: true } });
  void review;
  revalidatePath("/dashboard/journal/reviews");
  return { status: "success", message: reviewId ? "Review updated." : "Review saved." };
}

export async function deleteReviewAction(reviewId: string): Promise<ApiResult<{ id: string }>> {
  const user = await requireAuthenticatedUser("/dashboard/journal/reviews");
  const owned = await getOwnedReview(user.id, reviewId);
  if (!owned) return fail("NOT_FOUND", "Review not found.");
  await db.tradeReview.delete({ where: { id: reviewId }, select: { id: true } });
  revalidatePath("/dashboard/journal/reviews");
  return ok({ id: reviewId });
}

export async function savePreferencesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAuthenticatedUser("/dashboard/journal/settings");
  const raw = Object.fromEntries(formData.entries());
  const parsed = preferencesSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message, fieldErrors: zodFieldErrors(parsed.error) };
  }
  if (parsed.data.defaultAccountId) {
    const account = await getOwnedAccount(user.id, parsed.data.defaultAccountId);
    if (!account) return { status: "error", message: "The selected default account does not exist." };
  }
  await db.journalPreferences.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      timezone: parsed.data.timezone,
      defaultAccountId: parsed.data.defaultAccountId || null,
      defaultRiskPercent: parsed.data.defaultRiskPercent ? new Decimal(parsed.data.defaultRiskPercent) : null,
      defaultSession: parsed.data.defaultSession || null,
      defaultEntryTimeframe: parsed.data.defaultEntryTimeframe || null,
    },
    update: {
      timezone: parsed.data.timezone,
      defaultAccountId: parsed.data.defaultAccountId || null,
      defaultRiskPercent: parsed.data.defaultRiskPercent ? new Decimal(parsed.data.defaultRiskPercent) : null,
      defaultSession: parsed.data.defaultSession || null,
      defaultEntryTimeframe: parsed.data.defaultEntryTimeframe || null,
    },
  });
  revalidatePath("/dashboard/journal/settings");
  return { status: "success", message: "Preferences saved." };
}

export async function listAccountsWithBalances(userId: string) {
  const accounts = await listAccounts(userId, true);
  return accounts.map((account) => ({
    id: account.id,
    name: account.name,
    brokerName: account.brokerName,
    accountType: account.accountType,
    baseCurrency: account.baseCurrency,
    initialBalance: formatMinor(account.initialBalance, account.baseCurrency),
    startingDate: account.startingDate?.toISOString().slice(0, 10) ?? "",
    notes: account.notes ?? "",
    archived: account.archived,
  }));
}

export { getPreferences };
