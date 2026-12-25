import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUnsubscribeToken } from "@/modules/communications/unsubscribe-token";

const mocks = vi.hoisted(() => ({
  templateFindUnique: vi.fn(),
  templateUpsert: vi.fn(),
  logFindUnique: vi.fn(),
  logUpsert: vi.fn(),
  logUpdate: vi.fn(),
  logCreate: vi.fn(),
  logGroupBy: vi.fn(),
  logFindMany: vi.fn(),
  prefFindUnique: vi.fn(),
  prefUpsert: vi.fn(),
  announcementFindUnique: vi.fn(),
  announcementFindMany: vi.fn(),
  announcementUpdate: vi.fn(),
  announcementGroupBy: vi.fn(),
  deliveryCreateMany: vi.fn(),
  deliveryFindMany: vi.fn(),
  deliveryUpdate: vi.fn(),
  deliveryCount: vi.fn(),
  deliveryGroupBy: vi.fn(),
  userFindMany: vi.fn(),
  userCount: vi.fn(),
  auditFindFirst: vi.fn(),
  writeAudit: vi.fn(),
  createNotification: vi.fn(),
  sendEmail: vi.fn(),
  emailConfigured: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    emailTemplate: { findUnique: mocks.templateFindUnique, upsert: mocks.templateUpsert },
    emailMessageLog: {
      findUnique: mocks.logFindUnique,
      upsert: mocks.logUpsert,
      update: mocks.logUpdate,
      create: mocks.logCreate,
      groupBy: mocks.logGroupBy,
      findMany: mocks.logFindMany,
    },
    userPreference: { findUnique: mocks.prefFindUnique, upsert: mocks.prefUpsert },
    announcement: {
      findUnique: mocks.announcementFindUnique,
      findMany: mocks.announcementFindMany,
      update: mocks.announcementUpdate,
      groupBy: mocks.announcementGroupBy,
    },
    announcementDelivery: {
      createMany: mocks.deliveryCreateMany,
      findMany: mocks.deliveryFindMany,
      update: mocks.deliveryUpdate,
      count: mocks.deliveryCount,
      groupBy: mocks.deliveryGroupBy,
    },
    user: { findMany: mocks.userFindMany, count: mocks.userCount },
    auditLog: { findFirst: mocks.auditFindFirst },
  },
}));

vi.mock("@/lib/email", () => ({
  sendEmail: mocks.sendEmail,
  emailConfigured: mocks.emailConfigured,
}));

vi.mock("@/lib/env", () => ({
  env: {
    AUTH_SECRET: "test-secret-at-least-32-characters-long",
    APP_URL: "https://academy.example",
    NEXT_PUBLIC_APP_URL: undefined,
    NEXT_PUBLIC_SITE_URL: undefined,
    VERCEL_PROJECT_PRODUCTION_URL: undefined,
  },
}));

vi.mock("@/lib/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("@/lib/notifications", () => ({ createNotification: mocks.createNotification }));

const { sendTemplatedEmail, canSendOptionalEmail, ensureDefaultEmailTemplates } = await import(
  "@/modules/communications/service"
);
const { deliverAnnouncement, runCommunicationJobs } = await import(
  "@/modules/communications/announcements"
);
const { applyUnsubscribe } = await import("@/modules/communications/unsubscribe");

const template = {
  id: "tpl_1",
  key: "announcement.general",
  subject: "{{announcementTitle}}",
  textBody: "Hi {{name}}, {{announcementMessage}} {{unsubscribeUrl}}",
  htmlBody: null,
  enabled: true,
  status: "ACTIVE",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.templateUpsert.mockResolvedValue({});
  mocks.templateFindUnique.mockResolvedValue(template);
  mocks.logFindUnique.mockResolvedValue(null);
  mocks.logUpsert.mockResolvedValue({ id: "log_1" });
  mocks.logUpdate.mockResolvedValue({});
  mocks.logCreate.mockResolvedValue({});
  mocks.userCount.mockResolvedValue(2);
  mocks.prefFindUnique.mockResolvedValue({
    notifyEducationalEmails: false,
    notifyPromotionalEmails: true,
    notifyAnnouncements: true,
    notifyEmail: true,
    notifyCommunity: true,
    notifyCourseUpdates: true,
  });
  mocks.emailConfigured.mockReturnValue(true);
  mocks.sendEmail.mockResolvedValue({ delivered: true, provider: "resend" });
  mocks.writeAudit.mockResolvedValue({});
  mocks.createNotification.mockResolvedValue({ id: "notif_1" });
  mocks.deliveryCreateMany.mockResolvedValue({ count: 2 });
  mocks.deliveryUpdate.mockResolvedValue({});
  mocks.deliveryCount.mockResolvedValue(0);
  mocks.prefUpsert.mockResolvedValue({});
});

describe("sendTemplatedEmail", () => {
  it("logs SENT only when the provider accepts the request and includes an unsubscribe link for optional mail", async () => {
    const outcome = await sendTemplatedEmail({
      eventKey: "announcement.test",
      templateKey: "announcement.general",
      to: "student@example.com",
      userId: "u1",
      optionalCategory: "announcement",
      variables: { name: "Ada", announcementTitle: "Update", announcementMessage: "Hello" },
    });
    expect(outcome).toEqual({ delivered: true, skipped: false, provider: "resend", reason: undefined });
    const sent = mocks.sendEmail.mock.calls[0]?.[0];
    expect(sent?.to).toBe("student@example.com");
    expect(sent?.subject).toBe("Update");
    expect(sent?.text).toContain("/unsubscribe?token=");
    expect(sent?.text).toContain("Hi Ada, Hello");
    expect(mocks.logUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "SENT", provider: "resend" }) }),
    );
  });

  it("is idempotent: a repeated key does not call the provider again", async () => {
    mocks.logFindUnique.mockResolvedValue({ status: "SENT", provider: "resend" });
    const outcome = await sendTemplatedEmail({
      eventKey: "announcement.test",
      templateKey: "announcement.general",
      to: "student@example.com",
      idempotencyKey: "stable-key",
      variables: { name: "Ada" },
    });
    expect(outcome).toEqual({ delivered: true, skipped: false, provider: "resend", reason: "duplicate" });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("gates optional email on explicit opt-in and logs SKIPPED", async () => {
    mocks.prefFindUnique.mockResolvedValue({ notifyPromotionalEmails: false, notifyEmail: false });
    const outcome = await sendTemplatedEmail({
      eventKey: "announcement.test",
      templateKey: "announcement.general",
      to: "student@example.com",
      userId: "u1",
      optionalCategory: "announcement",
      variables: { name: "Ada" },
    });
    expect(outcome).toEqual({ delivered: false, skipped: true, provider: "noop", reason: "preference_opt_out" });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.logUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ status: "SKIPPED", error: "preference_opt_out" }) }),
    );
  });

  it("reports FAILED honestly when the provider rejects the send", async () => {
    mocks.sendEmail.mockResolvedValue({ delivered: false, provider: "noop", reason: "not_configured" });
    const outcome = await sendTemplatedEmail({
      eventKey: "announcement.test",
      templateKey: "announcement.general",
      to: "student@example.com",
      variables: { name: "Ada" },
    });
    expect(outcome.delivered).toBe(false);
    expect(mocks.logUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "FAILED", error: "not_configured" }) }),
    );
  });

  it("seeds baseline templates idempotently", async () => {
    await ensureDefaultEmailTemplates();
    expect(mocks.templateUpsert).toHaveBeenCalledWith(expect.objectContaining({ update: {} }));
  });
});

describe("optional email preferences", () => {
  it("requires explicit opt-in per category", async () => {
    mocks.prefFindUnique.mockResolvedValue({
      notifyEducationalEmails: true,
      notifyPromotionalEmails: false,
      notifyAnnouncements: true,
      notifyEmail: true,
      notifyCommunity: false,
      notifyCourseUpdates: false,
    });
    expect(await canSendOptionalEmail("u1", "newsletter")).toBe(true);
    expect(await canSendOptionalEmail("u1", "promotional")).toBe(false);
    expect(await canSendOptionalEmail("u1", "announcement")).toBe(false);
    mocks.prefFindUnique.mockResolvedValue({
      notifyEducationalEmails: false,
      notifyPromotionalEmails: true,
      notifyAnnouncements: true,
      notifyEmail: false,
    });
    expect(await canSendOptionalEmail("u1", "announcement")).toBe(true);
  });

  it("applies a signed unsubscribe to optional email fields only", async () => {
    const token = createUnsubscribeToken(
      { userId: "u1", categories: ["promotional", "all"], exp: 9_999_999_999_999 },
      "test-secret-at-least-32-characters-long",
    );
    const result = await applyUnsubscribe(token, ["promotional"]);
    expect(result).toEqual({ ok: true, categories: ["promotional"] });
    expect(mocks.prefUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { notifyEducationalEmails: false, notifyPromotionalEmails: false },
      }),
    );
  });
});

describe("announcement delivery", () => {
  const published = {
    id: "ann_1",
    status: "PUBLISHED",
    title: "Scheduled maintenance",
    message: "Live classrooms are unavailable on Sunday.",
    audience: "ALL",
    audienceRef: null,
    publishInApp: true,
    sendEmail: true,
  };

  it("creates unique delivery rows and honours in-app opt-outs", async () => {
    mocks.announcementFindUnique.mockResolvedValue(published);
    mocks.userFindMany.mockResolvedValue([
      { id: "u1", email: "a@example.com", name: "Ada", preferences: { notifyAnnouncements: true } },
      { id: "u2", email: "b@example.com", name: "Ben", preferences: { notifyAnnouncements: false } },
    ]);
    mocks.deliveryFindMany.mockResolvedValue([
      { id: "d1", userId: "u1", channel: "IN_APP", idempotencyKey: "k1", user: { id: "u1", email: "a@example.com", name: "Ada", preferences: { notifyAnnouncements: true } } },
      { id: "d2", userId: "u2", channel: "IN_APP", idempotencyKey: "k2", user: { id: "u2", email: "b@example.com", name: "Ben", preferences: { notifyAnnouncements: false } } },
      { id: "d3", userId: "u1", channel: "EMAIL", idempotencyKey: "k3", user: { id: "u1", email: "a@example.com", name: "Ada", preferences: { notifyAnnouncements: true } } },
    ]);

    const result = await deliverAnnouncement("ann_1");
    expect(mocks.deliveryCreateMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true, data: expect.arrayContaining([
        expect.objectContaining({ userId: "u1", channel: "IN_APP", status: "PENDING" }),
        expect.objectContaining({ userId: "u2", channel: "EMAIL", status: "PENDING" }),
      ]) }),
    );
    expect(result.sent).toBe(2);
    expect(result.skipped).toBe(1);
    expect(mocks.createNotification).toHaveBeenCalledTimes(1);
    expect(mocks.deliveryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "SKIPPED", error: "preference_opt_out" }) }),
    );
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("publishes due scheduled announcements and retries failed deliveries on the cron sweep", async () => {
    mocks.announcementFindMany.mockResolvedValue([{ id: "ann_1", status: "SCHEDULED" }]);
    mocks.announcementUpdate.mockResolvedValue({});
    mocks.announcementFindUnique.mockResolvedValue(published);
    mocks.userFindMany.mockResolvedValue([]);
    mocks.deliveryFindMany.mockResolvedValue([]);

    const result = await runCommunicationJobs(new Date());
    expect(result.published).toBe(1);
    expect(mocks.announcementUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "PUBLISHED" }) }),
    );
  });
});
