import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import type { SessionUser } from "@/types/auth";

/**
 * Instructor earnings statements — service tests against the REAL database.
 * Covers session/ownership scoping (instructor sees only their own statement,
 * admin with compensation:manage may read any), UTC month attribution (payment
 * date vs adjustment computation date), per-currency totals that are never
 * combined, and CSV safety (formula injection vs signed numbers).
 */

config();
// The remote test database occasionally needs more than Vitest's 5s default
// for the first query of a run.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1]
  : process.env.DATABASE_URL;
process.env.DATABASE_URL = realDatabaseUrl;

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
const earnings = await import("@/modules/instructors/earnings");

let admin: SessionUser;
let instructor1: SessionUser;
let instructor2: SessionUser;
let student: SessionUser;
let categoryId: string;
let courseId: string;
let agreement1Id: string;
let agreement2Id: string;
const userIds: string[] = [];

async function makeUser(role: string, tag: string): Promise<SessionUser> {
  const user = (await db.user.create({
    data: {
      email: `earnings-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@test.example`,
      name: `Earnings ${tag}`,
      role: role as never,
      passwordHash: null,
    },
  })) as never as SessionUser;
  userIds.push(user.id);
  return user;
}

async function makePayment(input: {
  userId: string;
  amountMinor: number;
  currency: string;
  paidAt: Date;
  reference: string;
}) {
  return db.payment.create({
    data: {
      userId: input.userId,
      reference: input.reference,
      provider: "PAYSTACK",
      status: "SUCCESS",
      amountMinor: input.amountMinor,
      amountPaidMinor: input.amountMinor,
      currency: input.currency,
      paidAt: input.paidAt,
      verifiedAt: input.paidAt,
    },
    select: { id: true },
  });
}

beforeAll(async () => {
  admin = await makeUser("ADMIN", "adm");
  instructor1 = await makeUser("INSTRUCTOR", "i1");
  instructor2 = await makeUser("INSTRUCTOR", "i2");
  student = await makeUser("STUDENT", "s1");

  const category = await db.courseCategory.create({
    data: { name: "Earnings Probe", slug: `earnings-${Date.now()}` },
    select: { id: true },
  });
  categoryId = category.id;
  const course = await db.course.create({
    data: {
      title: `Earnings Probe Course ${Date.now()}`,
      slug: `earnings-course-${Date.now()}`,
      shortDescription: "probe",
      fullDescription: "probe course",
      categoryId,
      difficulty: "BEGINNER",
      access: "FREE",
      status: "PUBLISHED",
      createdById: instructor1.id,
    },
    select: { id: true },
  });
  courseId = course.id;

  const agreement1 = await db.instructorCompensationAgreement.create({
    data: {
      instructorId: instructor1.id,
      type: "REVENUE_SHARE",
      courseId,
      percentage: 25,
      currency: "NGN",
      status: "ACTIVE",
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
    },
    select: { id: true },
  });
  agreement1Id = agreement1.id;

  const agreement2 = await db.instructorCompensationAgreement.create({
    data: {
      instructorId: instructor2.id,
      type: "REVENUE_SHARE",
      percentage: 10,
      currency: "USD",
      status: "ACTIVE",
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
    },
    select: { id: true },
  });
  agreement2Id = agreement2.id;

  const octoberPayment = await makePayment({
    userId: student.id,
    amountMinor: 100_000,
    currency: "NGN",
    paidAt: new Date("2026-10-05T12:00:00Z"),
    reference: `earnings-oct-${Date.now()}`,
  });
  const novemberPayment = await makePayment({
    userId: student.id,
    amountMinor: 20_000,
    currency: "USD",
    paidAt: new Date("2026-11-10T12:00:00Z"),
    reference: `earnings-nov-${Date.now()}`,
  });
  await makePayment({
    userId: student.id,
    amountMinor: 50_000,
    currency: "NGN",
    paidAt: new Date("2026-11-15T12:00:00Z"),
    reference: `earnings-other-${Date.now()}`,
  });

  // Payment-based records are attributed to the verified payment date even
  // though the records were computed later.
  await db.instructorCompensationRecord.createMany({
    data: [
      {
        agreementId: agreement1Id,
        sourceType: "PAYMENT",
        sourceId: octoberPayment.id,
        amountMinor: 25_000,
        currency: "NGN",
        note: "25% share",
        computedAt: new Date("2026-12-01T09:00:00Z"),
      },
      {
        agreementId: agreement1Id,
        sourceType: "PAYMENT",
        sourceId: novemberPayment.id,
        amountMinor: 5_000,
        currency: "USD",
        note: "25% share",
        computedAt: new Date("2026-12-02T09:00:00Z"),
      },
      {
        agreementId: agreement1Id,
        sourceType: "REFUND",
        sourceId: octoberPayment.id,
        amountMinor: -2_500,
        currency: "NGN",
        note: "=SUM(A1), probe",
        computedAt: new Date("2026-11-20T09:00:00Z"),
      },
    ],
  });

  await db.instructorCompensationRecord.create({
    data: {
      agreementId: agreement2Id,
      sourceType: "ADJUSTMENT",
      sourceId: `manual-${Date.now()}`,
      amountMinor: 1_000,
      currency: "USD",
      computedAt: new Date("2026-11-25T09:00:00Z"),
    },
  });
}, 120_000);

afterAll(async () => {
  // Best-effort cleanup: a failed assertion must not leak probe rows into the
  // shared development database. Deletes run in FK order (records cascade from
  // agreements) and each step is isolated so one failure cannot block the rest.
  const steps: (() => Promise<{ count: number }>)[] = [
    () =>
      db.instructorCompensationRecord.deleteMany({
        where: { agreement: { instructorId: { in: userIds } } },
      }),
    () =>
      db.instructorCompensationAgreement.deleteMany({
        where: { id: { in: [agreement1Id, agreement2Id].filter(Boolean) } },
      }),
    () => db.payment.deleteMany({ where: { userId: { in: userIds } } }),
    () => db.course.deleteMany({ where: { id: courseId } }),
    () => db.courseCategory.deleteMany({ where: { id: categoryId } }),
    () => db.user.deleteMany({ where: { id: { in: userIds } } }),
  ];
  for (const step of steps) {
    await step().catch(() => undefined);
  }
  await db.$disconnect();
}, 120_000);

describe("instructor earnings statements", () => {
  test("attributes payment records to the payment month, not the computation month", async () => {
    const result = await earnings.getEarningsStatement(instructor1, { period: "2026-10" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.statement.recordCount).toBe(1);
    const line = result.data.statement.lines[0];
    expect(line?.sourceReference).toMatch(/^earnings-oct-/);
    expect(result.data.statement.totals).toEqual([
      {
        currency: "NGN",
        grossMinor: 25_000,
        adjustmentsMinor: 0,
        netMinor: 25_000,
        recordCount: 1,
      },
    ]);
    expect(line?.scopeLabel).toContain("Earnings Probe Course");
  });

  test("keeps currencies separate and applies negative adjustments", async () => {
    const result = await earnings.getEarningsStatement(instructor1, { period: "2026-11" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.statement.recordCount).toBe(2);
    expect(result.data.statement.totals).toEqual([
      {
        currency: "NGN",
        grossMinor: 0,
        adjustmentsMinor: -2_500,
        netMinor: -2_500,
        recordCount: 1,
      },
      { currency: "USD", grossMinor: 5_000, adjustmentsMinor: 0, netMinor: 5_000, recordCount: 1 },
    ]);
  });

  test("defaults to the latest statement month and lists available months", async () => {
    const result = await earnings.getEarningsStatement(instructor1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.statement.period).toBe("2026-11");
    expect(result.data.statement.availablePeriods.map((period) => period.value)).toEqual([
      "2026-11",
      "2026-10",
    ]);
    expect(result.data.statement.agreementCount).toBe(1);
  });

  test("instructors cannot read another instructor's statement", async () => {
    const result = await earnings.getEarningsStatement(instructor1, {
      instructorId: instructor2.id,
      period: "2026-11",
    });
    expect(result).toEqual({
      ok: false,
      code: "FORBIDDEN",
      message: "Financial administrator access required.",
    });
  });

  test("students cannot read statements", async () => {
    const result = await earnings.getEarningsStatement(student, { period: "2026-11" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("FORBIDDEN");
  });

  test("financial administrators can read any instructor's statement", async () => {
    const result = await earnings.getEarningsStatement(admin, {
      instructorId: instructor2.id,
      period: "2026-11",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.instructor.id).toBe(instructor2.id);
    expect(result.data.statement.totals).toEqual([
      { currency: "USD", grossMinor: 1_000, adjustmentsMinor: 0, netMinor: 1_000, recordCount: 1 },
    ]);
  });

  test("rejects malformed periods and unknown instructors", async () => {
    const malformed = await earnings.getEarningsStatement(instructor1, { period: "2026-13" });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.code).toBe("VALIDATION");

    const missing = await earnings.getEarningsStatement(admin, {
      instructorId: "does-not-exist",
      period: "2026-11",
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.code).toBe("NOT_FOUND");
  });

  test("CSV keeps signed numbers numeric and neutralises formulas", async () => {
    const result = await earnings.getEarningsStatement(instructor1, { period: "2026-11" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const csv = earnings.statementToCsv(result.data);
    const rows = csv.split("\n");
    expect(rows[0]).toBe(
      "statement_period,instructor_email,date,agreement_type,agreement_status,scope,percentage,source_type,payment_reference,amount_minor,currency,note",
    );
    expect(csv).toContain(",2026-11-20,REVENUE_SHARE,ACTIVE,");
    expect(csv).toContain(",-2500,NGN,");
    expect(csv).not.toContain("'-2500");
    expect(csv).toContain(`"'=SUM(A1), probe"`);
  });

  test("admin overview groups agreements and all-time totals per instructor", async () => {
    const result = await earnings.listInstructorEarningsOverview(admin);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const row1 = result.data.find((row) => row.instructor.id === instructor1.id);
    const row2 = result.data.find((row) => row.instructor.id === instructor2.id);
    expect(row1?.agreementCount).toBe(1);
    expect(row1?.recordCount).toBe(3);
    expect(row1?.totals).toEqual([
      {
        currency: "NGN",
        grossMinor: 25_000,
        adjustmentsMinor: -2_500,
        netMinor: 22_500,
        recordCount: 2,
      },
      { currency: "USD", grossMinor: 5_000, adjustmentsMinor: 0, netMinor: 5_000, recordCount: 1 },
    ]);
    expect(row2?.totals).toEqual([
      { currency: "USD", grossMinor: 1_000, adjustmentsMinor: 0, netMinor: 1_000, recordCount: 1 },
    ]);

    const denied = await earnings.listInstructorEarningsOverview(instructor1);
    expect(denied.ok).toBe(false);
  });
});
