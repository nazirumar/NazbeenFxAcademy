import "server-only";
import { db } from "@/lib/db";
import { formatMinor } from "@/modules/billing/money";
import { hasMinimumRole, hasPermission } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { CompensationSourceType, CompensationType } from "@prisma/client";

/**
 * Instructor EARNINGS STATEMENTS (read-only).
 *
 * A statement is a per-month view over Phase 13 compensation calculation
 * records. It never moves money: it lists what was calculated from verified
 * payments and recorded adjustments. Instructors may read their own statement;
 * `compensation:manage` administrators may read any instructor's statement.
 * Agreement configuration and record management stay admin-only
 * (`src/modules/instructors/compensation.ts`).
 *
 * Periods are UTC calendar months. PAYMENT records are attributed to the
 * verified payment date; refund/chargeback/adjustment records use their
 * computation date. Amounts are signed integer minor units and are never
 * summed across currencies.
 */

export type EarningsResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "FORBIDDEN" | "NOT_FOUND" | "VALIDATION"; message: string };

export const EARNINGS_PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface EarningsPeriod {
  value: string;
  label: string;
}

export interface EarningsLine {
  recordId: string;
  occurredAt: Date;
  sourceType: CompensationSourceType;
  sourceReference: string | null;
  amountMinor: number;
  currency: string;
  note: string | null;
  agreementId: string;
  agreementType: CompensationType;
  agreementStatus: string;
  percentage: number | null;
  fixedAmountMinor: number | null;
  scopeLabel: string;
}

export interface EarningsCurrencyTotal {
  currency: string;
  grossMinor: number;
  adjustmentsMinor: number;
  netMinor: number;
  recordCount: number;
}

export interface EarningsStatement {
  period: string;
  periodLabel: string;
  periodStart: Date;
  periodEnd: Date;
  lines: EarningsLine[];
  totals: EarningsCurrencyTotal[];
  recordCount: number;
  agreementCount: number;
  availablePeriods: EarningsPeriod[];
  generatedAt: Date;
}

export interface EarningsInstructor {
  id: string;
  displayName: string;
  email: string;
}

export interface InstructorEarningsOverviewRow {
  instructor: EarningsInstructor;
  agreementCount: number;
  recordCount: number;
  totals: EarningsCurrencyTotal[];
  lastRecordAt: Date | null;
}

const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const dayFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function isEarningsPeriod(value: string | null | undefined): value is string {
  return typeof value === "string" && EARNINGS_PERIOD_PATTERN.test(value);
}

export function currentEarningsPeriod(now = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function earningsPeriodRange(period: string): { start: Date; end: Date } {
  if (!EARNINGS_PERIOD_PATTERN.test(period)) {
    throw new Error(`Invalid earnings period: ${period}`);
  }
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(5, 7));
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}

export function earningsPeriodLabel(period: string): string {
  return monthFormatter.format(earningsPeriodRange(period).start);
}

/** Formats signed minor units without hiding the sign behind the currency symbol. */
export function formatSignedMinor(amountMinor: number, currency: string): string {
  return amountMinor < 0
    ? `-${formatMinor(Math.abs(amountMinor), currency)}`
    : formatMinor(amountMinor, currency);
}

function forbidden<T>(message: string): EarningsResult<T> {
  return { ok: false, code: "FORBIDDEN", message };
}

interface AgreementRow {
  id: string;
  type: CompensationType;
  status: string;
  courseId: string | null;
  programId: string | null;
  fixedAmountMinor: number | null;
  percentage: number | null;
  currency: string;
}

interface RecordRow {
  id: string;
  agreementId: string;
  sourceType: CompensationSourceType;
  sourceId: string;
  amountMinor: number;
  currency: string;
  note: string | null;
  computedAt: Date;
}

interface LoadedEarnings {
  instructor: EarningsInstructor;
  agreements: Map<string, AgreementRow>;
  records: RecordRow[];
  paymentMeta: Map<string, { occurredAt: Date; reference: string }>;
  scopeLabels: Map<string, string>;
}

async function loadInstructorEarnings(instructorId: string): Promise<LoadedEarnings | null> {
  const instructor = await db.user.findUnique({
    where: { id: instructorId },
    select: {
      id: true,
      name: true,
      email: true,
      profile: { select: { displayName: true } },
    },
  });
  if (!instructor) return null;

  const agreementRows = await db.instructorCompensationAgreement.findMany({
    where: { instructorId },
    select: {
      id: true,
      type: true,
      status: true,
      courseId: true,
      programId: true,
      fixedAmountMinor: true,
      percentage: true,
      currency: true,
    },
    orderBy: { effectiveFrom: "desc" },
  });
  const agreements = new Map(agreementRows.map((agreement) => [agreement.id, agreement]));

  const records = agreements.size
    ? await db.instructorCompensationRecord.findMany({
        where: { agreementId: { in: [...agreements.keys()] } },
        select: {
          id: true,
          agreementId: true,
          sourceType: true,
          sourceId: true,
          amountMinor: true,
          currency: true,
          note: true,
          computedAt: true,
        },
        orderBy: { computedAt: "desc" },
        take: 5000,
      })
    : [];

  const paymentIds = records
    .filter((record) => record.sourceType === "PAYMENT")
    .map((record) => record.sourceId);
  const payments = paymentIds.length
    ? await db.payment.findMany({
        where: { id: { in: paymentIds } },
        select: { id: true, paidAt: true, createdAt: true, reference: true },
      })
    : [];
  const paymentMeta = new Map(
    payments.map((payment) => [
      payment.id,
      { occurredAt: payment.paidAt ?? payment.createdAt, reference: payment.reference },
    ]),
  );

  const courseIds = agreementRows
    .map((agreement) => agreement.courseId)
    .filter((id): id is string => Boolean(id));
  const programIds = agreementRows
    .map((agreement) => agreement.programId)
    .filter((id): id is string => Boolean(id));
  const [courses, programs] = await Promise.all([
    courseIds.length
      ? db.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } })
      : [],
    programIds.length
      ? db.mentorshipProgram.findMany({
          where: { id: { in: programIds } },
          select: { id: true, title: true },
        })
      : [],
  ]);
  const courseTitles = new Map(courses.map((course) => [course.id, course.title]));
  const programTitles = new Map(programs.map((program) => [program.id, program.title]));

  // Scope labels live on the agreement; records are grouped by agreement.
  const scopeLabels = new Map<string, string>();
  for (const agreement of agreementRows) {
    const parts: string[] = [];
    if (agreement.courseId) {
      parts.push(`Course: ${courseTitles.get(agreement.courseId) ?? "removed course"}`);
    }
    if (agreement.programId) {
      parts.push(`Program: ${programTitles.get(agreement.programId) ?? "removed program"}`);
    }
    scopeLabels.set(agreement.id, parts.length ? parts.join(" · ") : "All academy revenue");
  }

  return {
    instructor: {
      id: instructor.id,
      displayName: instructor.profile?.displayName ?? instructor.name ?? instructor.email,
      email: instructor.email,
    },
    agreements,
    records,
    paymentMeta,
    scopeLabels,
  };
}

function recordOccurredAt(record: RecordRow, paymentMeta: LoadedEarnings["paymentMeta"]): Date {
  if (record.sourceType === "PAYMENT") {
    return paymentMeta.get(record.sourceId)?.occurredAt ?? record.computedAt;
  }
  return record.computedAt;
}

function totalsFromAmounts(
  items: { amountMinor: number; currency: string }[],
): EarningsCurrencyTotal[] {
  const byCurrency = new Map<string, EarningsCurrencyTotal>();
  for (const item of items) {
    const total = byCurrency.get(item.currency) ?? {
      currency: item.currency,
      grossMinor: 0,
      adjustmentsMinor: 0,
      netMinor: 0,
      recordCount: 0,
    };
    total.recordCount += 1;
    total.netMinor += item.amountMinor;
    if (item.amountMinor >= 0) total.grossMinor += item.amountMinor;
    else total.adjustmentsMinor += item.amountMinor;
    byCurrency.set(item.currency, total);
  }
  return [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

function totalsFor(lines: EarningsLine[]): EarningsCurrencyTotal[] {
  return totalsFromAmounts(lines);
}

function buildStatement(loaded: LoadedEarnings, period: string): EarningsStatement {
  const { start, end } = earningsPeriodRange(period);
  const allLines: (EarningsLine & { agreementId: string })[] = [];

  for (const record of loaded.records) {
    const agreement = loaded.agreements.get(record.agreementId);
    if (!agreement) continue;
    allLines.push({
      recordId: record.id,
      occurredAt: recordOccurredAt(record, loaded.paymentMeta),
      sourceType: record.sourceType,
      sourceReference: loaded.paymentMeta.get(record.sourceId)?.reference ?? null,
      amountMinor: record.amountMinor,
      currency: record.currency,
      note: record.note,
      agreementId: agreement.id,
      agreementType: agreement.type,
      agreementStatus: agreement.status,
      percentage: agreement.percentage,
      fixedAmountMinor: agreement.fixedAmountMinor,
      scopeLabel: loaded.scopeLabels.get(agreement.id) ?? "All academy revenue",
    });
  }

  const periodValues = new Set(allLines.map((line) => toPeriodValue(line.occurredAt)));
  const availablePeriods = [...periodValues]
    .sort((a, b) => b.localeCompare(a))
    .map((value) => ({ value, label: earningsPeriodLabel(value) }));

  const lines = allLines
    .filter((line) => line.occurredAt >= start && line.occurredAt < end)
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

  return {
    period,
    periodLabel: earningsPeriodLabel(period),
    periodStart: start,
    periodEnd: end,
    lines,
    totals: totalsFor(lines),
    recordCount: lines.length,
    agreementCount: loaded.agreements.size,
    availablePeriods,
    generatedAt: new Date(),
  };
}

function toPeriodValue(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function resolveInstructor(
  actor: SessionUser,
  instructorId: string | undefined,
): Promise<EarningsResult<string>> {
  const targetId = instructorId ?? actor.id;
  if (targetId === actor.id) {
    return hasMinimumRole(actor, "INSTRUCTOR")
      ? { ok: true, data: targetId }
      : forbidden("Instructor access required.");
  }
  return hasPermission(actor, "compensation:manage")
    ? { ok: true, data: targetId }
    : forbidden("Financial administrator access required.");
}

export async function getEarningsStatement(
  actor: SessionUser,
  input: { period?: string; instructorId?: string } = {},
): Promise<EarningsResult<{ instructor: EarningsInstructor; statement: EarningsStatement }>> {
  const resolved = await resolveInstructor(actor, input.instructorId);
  if (!resolved.ok) return resolved;

  if (input.period !== undefined && !isEarningsPeriod(input.period)) {
    return { ok: false, code: "VALIDATION", message: "Period must look like YYYY-MM." };
  }

  const loaded = await loadInstructorEarnings(resolved.data);
  if (!loaded) return { ok: false, code: "NOT_FOUND", message: "Instructor not found." };

  const fallbackPeriod =
    loaded.records.length > 0
      ? latestPeriod(loaded.records, loaded.paymentMeta)
      : currentEarningsPeriod();

  const statement = buildStatement(loaded, input.period ?? fallbackPeriod);
  return { ok: true, data: { instructor: loaded.instructor, statement } };
}

function latestPeriod(records: RecordRow[], paymentMeta: LoadedEarnings["paymentMeta"]): string {
  let latest: Date | null = null;
  for (const record of records) {
    const occurredAt = recordOccurredAt(record, paymentMeta);
    if (latest === null || occurredAt > latest) latest = occurredAt;
  }
  return latest ? toPeriodValue(latest) : currentEarningsPeriod();
}

/** Admin overview: every instructor with agreements and all-time totals by currency. */
export async function listInstructorEarningsOverview(
  actor: SessionUser,
): Promise<EarningsResult<InstructorEarningsOverviewRow[]>> {
  if (!hasPermission(actor, "compensation:manage")) {
    return forbidden("Financial administrator access required.");
  }
  const agreements = await db.instructorCompensationAgreement.findMany({
    select: {
      id: true,
      instructorId: true,
      instructor: {
        select: {
          id: true,
          name: true,
          email: true,
          profile: { select: { displayName: true } },
        },
      },
      records: {
        select: {
          amountMinor: true,
          currency: true,
          sourceType: true,
          sourceId: true,
          computedAt: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 2000,
  });

  const paymentIds = agreements
    .flatMap((agreement) => agreement.records)
    .filter((record) => record.sourceType === "PAYMENT")
    .map((record) => record.sourceId);
  const payments = paymentIds.length
    ? await db.payment.findMany({
        where: { id: { in: paymentIds } },
        select: { id: true, paidAt: true, createdAt: true },
      })
    : [];
  const paymentMeta = new Map(
    payments.map((payment) => [payment.id, payment.paidAt ?? payment.createdAt]),
  );

  const byInstructor = new Map<string, InstructorEarningsOverviewRow>();
  for (const agreement of agreements) {
    const row = byInstructor.get(agreement.instructorId) ?? {
      instructor: {
        id: agreement.instructor.id,
        displayName:
          agreement.instructor.profile?.displayName ??
          agreement.instructor.name ??
          agreement.instructor.email,
        email: agreement.instructor.email,
      },
      agreementCount: 0,
      recordCount: 0,
      totals: [],
      lastRecordAt: null,
    };
    row.agreementCount += 1;

    const amounts = agreement.records.map((record) => ({
      amountMinor: record.amountMinor,
      currency: record.currency,
    }));
    row.recordCount += amounts.length;
    row.totals = mergeTotals(row.totals, totalsFromAmounts(amounts));

    for (const record of agreement.records) {
      const occurredAt =
        (record.sourceType === "PAYMENT" ? paymentMeta.get(record.sourceId) : undefined) ??
        record.computedAt;
      if (row.lastRecordAt === null || occurredAt > row.lastRecordAt) {
        row.lastRecordAt = occurredAt;
      }
    }
    byInstructor.set(agreement.instructorId, row);
  }

  return {
    ok: true,
    data: [...byInstructor.values()].sort((a, b) =>
      a.instructor.displayName.localeCompare(b.instructor.displayName),
    ),
  };
}

function mergeTotals(
  current: EarningsCurrencyTotal[],
  addition: EarningsCurrencyTotal[],
): EarningsCurrencyTotal[] {
  const byCurrency = new Map(current.map((total) => [total.currency, { ...total }]));
  for (const total of addition) {
    const existing = byCurrency.get(total.currency) ?? {
      currency: total.currency,
      grossMinor: 0,
      adjustmentsMinor: 0,
      netMinor: 0,
      recordCount: 0,
    };
    existing.grossMinor += total.grossMinor;
    existing.adjustmentsMinor += total.adjustmentsMinor;
    existing.netMinor += total.netMinor;
    existing.recordCount += total.recordCount;
    byCurrency.set(total.currency, existing);
  }
  return [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

/** CSV formula-injection protection that still leaves signed numbers numeric. */
export function csvCell(value: string): string {
  let sanitized = value;
  if (/^[=+@\t\r]/.test(sanitized)) sanitized = `'${sanitized}`;
  else if (/^-/.test(sanitized) && !/^-\d+(\.\d+)?$/.test(sanitized)) {
    sanitized = `'${sanitized}`;
  }
  if (/[",\n]/.test(sanitized)) return `"${sanitized.replaceAll('"', '""')}"`;
  return sanitized;
}

export function statementToCsv(input: {
  instructor: EarningsInstructor;
  statement: EarningsStatement;
}): string {
  const headers = [
    "statement_period",
    "instructor_email",
    "date",
    "agreement_type",
    "agreement_status",
    "scope",
    "percentage",
    "source_type",
    "payment_reference",
    "amount_minor",
    "currency",
    "note",
  ];
  const rows = input.statement.lines.map((line) => [
    input.statement.period,
    input.instructor.email,
    line.occurredAt.toISOString().slice(0, 10),
    line.agreementType,
    line.agreementStatus,
    line.scopeLabel,
    line.percentage === null ? "" : String(line.percentage),
    line.sourceType,
    line.sourceReference ?? "",
    String(line.amountMinor),
    line.currency,
    line.note ?? "",
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function formatEarningsPeriodRange(statement: EarningsStatement): string {
  const lastDay = new Date(statement.periodEnd.getTime() - 86_400_000);
  return `${dayFormatter.format(statement.periodStart)} – ${dayFormatter.format(lastDay)} (UTC)`;
}
