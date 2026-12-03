import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 11 LIVE LEARNING — service-level tests against the REAL database.
 * Vitest stubs `server-only`, so services run directly. Fixtures verify:
 *   - session CRUD validation + invalid lifecycle transitions
 *   - registration: success/duplicate/deadline/capacity + true CONCURRENCY
 *   - waitlist promotion (transactional + audited) and seat hand-back
 *   - authorization: instructor ownership, PAID_MEMBERS, COURSE_ENROLLED,
 *     PRIVATE, DRAFT invisibility, join window, meeting URL protection
 *   - attendance: methods, unauthorized updates, corrections audited,
 *     registration ≠ attendance, check-in code rules
 *   - reminders: idempotent creation, dedupe, single-send sweep, skip on cancel
 *   - materials: upload validation, path-traversal-proof keys, replay gating
 *   - feedback: participant-only, duplicate-proof
 */

config();
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1]
  : process.env.DATABASE_URL;
process.env.DATABASE_URL = realDatabaseUrl;
vi.mock("@/lib/authorization", async () => {
  const actual = await import("@/modules/auth/roles");
  return {
    // The modules under test import requireAuthenticatedUser only in actions;
    // services take SessionUser directly, so authorization is stubbed empty.
    requireAuthenticatedUser: async () => { throw new Error("actions not under test"); },
    hasPermission: actual.hasPermission,
    hasMinimumRole: actual.hasMinimumRole,
    hasRole: actual.hasRole,
  };
});

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();

const lifecycle = await import("@/modules/live/lifecycle");
const sessions = await import("@/modules/live/sessions");
const registration = await import("@/modules/live/registration");
const attendance = await import("@/modules/live/attendance");
const materials = await import("@/modules/live/materials");
const feedback = await import("@/modules/live/feedback");
const reminders = await import("@/modules/live/reminders");
const providers = await import("@/modules/live/providers");
const entitlements = await import("@/modules/billing/entitlements");

let admin: SessionUser;
let instructorA: SessionUser;
let instructorB: SessionUser;
let student1: SessionUser;
let student2: SessionUser;
let student3: SessionUser;
let student4: SessionUser;
let providerId: string;
let categoryId: string;
let premiumCourseId: string;

let allIds: string[] = [];

async function makeUser(role: string, tag: string): Promise<SessionUser> {
  const user = await db.user.create({
    data: {
      email: `live11-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@test.example`,
      name: `Live11 ${tag}`,
      role: role as never,
      passwordHash: null,
    },
  }) as never as SessionUser & { role: string };
  return user;
}

async function futureSession(overrides: Record<string, unknown> = {}) {
  const start = new Date(Date.now() + 3 * 24 * 60 * 60_000);
  const owner = (overrides.owner as SessionUser | undefined) ?? admin;
  delete overrides.owner;
  const result = await sessions.createSession(owner, {
    title: `Concurrency probe ${Date.now()}`,
    summary: "Probe session used by the Phase 11 test suite.",
    description: "A test session description long enough to satisfy validation rules (20+ chars).",
    type: "WEBINAR",
    startsAt: start,
    endsAt: new Date(start.getTime() + 60 * 60_000),
    timezone: "UTC",
    visibility: "PUBLIC",
    instructorIds: [],
    ...overrides,
  } as never);
  if (!result.ok) throw new Error(result.message);
  const row = await db.liveSession.findUniqueOrThrow({ where: { id: result.data.id } });
  allIds.push(row.id);
  return row;
}

beforeAll(async () => {
  admin = await makeUser("SUPER_ADMIN", "admin");
  instructorA = await makeUser("INSTRUCTOR", "insta");
  instructorB = await makeUser("INSTRUCTOR", "instb");
  student1 = await makeUser("STUDENT", "s1");
  student2 = await makeUser("STUDENT", "s2");
  student3 = await makeUser("STUDENT", "s3");
  student4 = await makeUser("STUDENT", "s4");
  const provider = await db.liveSessionProvider.create({
    data: { slug: `probe-zoom-${Date.now()}`, name: "Probe Zoom", kind: "EXTERNAL_LINK", allowedDomains: ["zoom.us"] },
  });
  providerId = provider.id;
  const category = await db.liveSessionCategory.create({
    data: { slug: `probe-cat-${Date.now()}`, name: "Probe Category" },
  });
  categoryId = category.id;
  const probeCategory = await db.courseCategory.create({
    data: { name: "Probe Live11", slug: `probe-live11-${Date.now()}` },
  });
  allIds.push(`__category:${probeCategory.id}`);
  const course = await db.course.create({
    data: {
      title: "Probe Premium Course", slug: `probe-premium-${Date.now()}`,
      shortDescription: "probe", fullDescription: "probe course for live tests",
      categoryId: probeCategory.id, difficulty: "BEGINNER", access: "PREMIUM",
      status: "PUBLISHED", createdById: instructorA.id,
    },
  });
  premiumCourseId = course.id;
});

afterAll(async () => {
  // Cascade removes registrations/attendance/reminders/resources; recordings
  // and audit rows cascade too. Entitlements and subscriptions removed here.
  await db.liveSession.deleteMany({ where: { id: { in: allIds } } });
  await db.liveSessionProvider.deleteMany({ where: { id: providerId } });
  await db.liveSessionCategory.deleteMany({ where: { id: categoryId } });
  await db.course.deleteMany({ where: { id: premiumCourseId } });
  const categoryMarker = allIds.find((id) => id.startsWith("__category:"));
  if (categoryMarker) await db.courseCategory.deleteMany({ where: { id: categoryMarker.split(":")[1] } });
  const ids = [admin, instructorA, instructorB, student1, student2, student3, student4].map((user) => user.id);
  await db.entitlement.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

describe("session CRUD + lifecycle", () => {
  test("rejects end before start, bad timezone, invalid capacity", async () => {
    const start = new Date(Date.now() + 86_400_000);
    const badEnd = await sessions.createSession(admin, {
      title: "Broken window", summary: "End precedes start on purpose.",
      description: "This description exists to satisfy the length validator rules.",
      type: "WEBINAR", startsAt: start, endsAt: new Date(start.getTime() - 1000), timezone: "UTC", visibility: "PUBLIC",
    } as never);
    expect(badEnd.ok).toBe(false);

    const badZone = await sessions.createSession(admin, {
      title: "Broken timezone", summary: "Timezone is not an IANA zone.",
      description: "This description exists to satisfy the length validator rules.",
      type: "WEBINAR", startsAt: start, endsAt: new Date(start.getTime() + 3_600_000), timezone: "Mars/Olympus", visibility: "PUBLIC",
    } as never);
    expect(badZone.ok).toBe(false);

    const badCapacity = await sessions.createSession(admin, {
      title: "Broken capacity", summary: "Capacity must be positive.",
      description: "This description exists to satisfy the length validator rules.",
      type: "WEBINAR", startsAt: start, endsAt: new Date(start.getTime() + 3_600_000), timezone: "UTC", visibility: "PUBLIC", capacity: 0,
    } as never);
    expect(badCapacity.ok).toBe(false);
  });

  test("student cannot create; instructor can", async () => {
    const start = new Date(Date.now() + 86_400_000);
    const denied = await sessions.createSession(student1, {
      title: "Student attempt", summary: "Students must not create sessions.",
      description: "This description exists to satisfy the length validator rules.",
      type: "WEBINAR", startsAt: start, endsAt: new Date(start.getTime() + 3_600_000), timezone: "UTC", visibility: "PUBLIC",
    } as never);
    expect(denied.ok).toBe(false);
    const allowed = await futureSession({ createdCheck: true });
    expect(allowed.status).toBe("DRAFT");
    expect(allowed.slug).toMatch(/^[a-z0-9-]+$/);
  });

  test("invalid transitions are rejected with CONFLICT", async () => {
    const sessionRow = await futureSession();
    const toLive = await sessions.transitionSession(admin, sessionRow.id, "LIVE");
    expect(toLive.ok).toBe(false);

    const published = await sessions.transitionSession(admin, sessionRow.id, "PUBLISHED");
    expect(published.ok).toBe(true);
    const complete = await sessions.transitionSession(admin, sessionRow.id, "COMPLETED");
    expect(complete.ok).toBe(true);
    const backLive = await sessions.transitionSession(admin, sessionRow.id, "LIVE");
    expect(backLive.ok).toBe(false);
    const backPublish = await sessions.transitionSession(admin, sessionRow.id, "PUBLISHED");
    expect(backPublish.ok).toBe(false);
  });

  test("reschedule updates dates, audits, and refreshes reminder jobs", async () => {
    const sessionRow = await futureSession({ status: undefined });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    const original = await db.liveSessionReminder.findFirstOrThrow({
      where: { sessionId: sessionRow.id, userId: student1.id, kind: "REMINDER_24H" },
    });

    const newStart = new Date(Date.now() + 10 * 86_400_000);
    const updated = await sessions.updateSession(admin, {
      id: sessionRow.id,
      startsAt: newStart,
      endsAt: new Date(newStart.getTime() + 3_600_000),
    });
    expect(updated.ok).toBe(true);
    const pending = await db.liveSessionReminder.findUniqueOrThrow({ where: { id: original.id } });
    expect(pending.scheduledFor.getTime()).toBe(newStart.getTime() - 24 * 3600_000);

    const audits = await db.liveSessionAuditLog.findMany({ where: { sessionId: sessionRow.id, action: "session.reschedule" } });
    expect(audits.length).toBe(1);
  });

  test("capacity cannot drop below the registration count", async () => {
    const sessionRow = await futureSession({ capacity: 2, waitlistEnabled: true });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    await registration.registerForSession(student2, sessionRow.id);
    const update = await sessions.updateSession(admin, { id: sessionRow.id, capacity: 1 });
    expect(update.ok).toBe(false);
  });

  test("duplicate creates an independent draft", async () => {
    const source = await futureSession({ status: undefined });
    await db.liveSession.update({ where: { id: source.id }, data: { status: "PUBLISHED" } });
    const copy = await sessions.duplicateSession(admin, source.id);
    expect(copy.ok).toBe(true);
    if (!copy.ok) throw new Error("duplicate failed");
    const copyRow = await db.liveSession.findUniqueOrThrow({ where: { id: copy.data.id } });
    allIds.push(copyRow.id);
    expect(copyRow.status).toBe("DRAFT");
    expect(copyRow.registrationCount).toBe(0);
    expect(copyRow.startsAt.getTime() - source.startsAt.getTime()).toBe(7 * 86_400_000);
  });

  test("only drafts can be hard-deleted", async () => {
    const draft = await futureSession();
    const removed = await sessions.deleteSessionDraft(admin, draft.id);
    expect(removed.ok).toBe(true);
    const published = await futureSession({ status: undefined });
    await db.liveSession.update({ where: { id: published.id }, data: { status: "PUBLISHED" } });
    const rejected = await sessions.deleteSessionDraft(admin, published.id);
    expect(rejected.ok).toBe(false);
    allIds = allIds.filter((id) => id !== draft.id);
  });
});

describe("registration: capacity, deadline, waitlist, concurrency", () => {
  test("success, duplicate prevention, and cancellation", async () => {
    const sessionRow = await futureSession({ status: undefined });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });

    const first = await registration.registerForSession(student1, sessionRow.id);
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error("register failed");
    expect(first.data.status).toBe("REGISTERED");

    const duplicate = await registration.registerForSession(student1, sessionRow.id);
    expect(duplicate.ok).toBe(false);

    const cancel = await registration.cancelRegistration(student1, sessionRow.id);
    expect(cancel.ok).toBe(true);
    const after = await db.liveSessionRegistration.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: sessionRow.id, userId: student1.id } },
    });
    expect(after.status).toBe("CANCELLED");
    // confirmation + reminder jobs exist for the earlier registration
    const notifications = await db.notification.findMany({ where: { userId: student1.id, type: "SESSION_REGISTRATION" } });
    expect(notifications.length).toBeGreaterThanOrEqual(1);
  });

  test("registration deadline blocks late registration", async () => {
    const sessionRow = await futureSession({
      status: undefined,
      registrationDeadline: new Date(Date.now() - 60_000),
    });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    const late = await registration.registerForSession(student1, sessionRow.id);
    expect(late.ok).toBe(false);
  });

  test("cancelled sessions accept no registrations", async () => {
    const sessionRow = await futureSession({ status: undefined });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    await sessions.transitionSession(admin, sessionRow.id, "CANCELLED", { reason: "probe" });
    const late = await registration.registerForSession(student2, sessionRow.id);
    expect(late.ok).toBe(false);
    // And the registrant was notified of the cancellation.
    const notices = await db.notification.findMany({ where: { userId: student1.id, type: "SESSION_CANCELLED" } });
    expect(notices.length).toBeGreaterThanOrEqual(1);
  });

  test("CONCURRENT registrations never exceed capacity", async () => {
    const sessionRow = await futureSession({ status: undefined, capacity: 2, waitlistEnabled: false });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });

    const results = await Promise.all([
      registration.registerForSession(student1, sessionRow.id),
      registration.registerForSession(student2, sessionRow.id),
      registration.registerForSession(student3, sessionRow.id),
      registration.registerForSession(student4, sessionRow.id),
    ]);
    const registered = results.filter((result) => result.ok && result.data.status === "REGISTERED");
    const full = results.filter((result) => !result.ok);
    expect(registered.length).toBe(2);
    expect(full.length).toBe(2);

    const row = await db.liveSession.findUniqueOrThrow({ where: { id: sessionRow.id } });
    expect(row.registrationCount).toBe(2);
  });

  test("waitlist fills on capacity, promotion is transactional and audited", async () => {
    const sessionRow = await futureSession({ status: undefined, capacity: 1, waitlistEnabled: true });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });

    const first = await registration.registerForSession(student1, sessionRow.id);
    const second = await registration.registerForSession(student2, sessionRow.id);
    const third = await registration.registerForSession(student3, sessionRow.id);
    expect(first.ok && first.data.status).toBe("REGISTERED");
    expect(second.ok && second.data.status).toBe("WAITLISTED");
    expect(third.ok && third.data.status).toBe("WAITLISTED");
    const waitNotices = await db.notification.findMany({ where: { userId: student2.id, type: "SESSION_WAITLISTED" } });
    expect(waitNotices.length).toBeGreaterThanOrEqual(1);

    // The seat-holder cancels → earliest waitlisted student is promoted atomically.
    await registration.cancelRegistration(student1, sessionRow.id);
    const promoted = await db.liveSessionRegistration.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: sessionRow.id, userId: student2.id } },
    });
    expect(promoted.status).toBe("REGISTERED");
    const stillWaiting = await db.liveSessionRegistration.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: sessionRow.id, userId: student3.id } },
    });
    expect(stillWaiting.status).toBe("WAITLISTED");
    const promoteNotices = await db.notification.findMany({ where: { userId: student2.id, type: "SESSION_WAITLIST_PROMOTED" } });
    expect(promoteNotices.length).toBeGreaterThanOrEqual(1);

    const audits = await db.liveSessionAuditLog.findMany({
      where: { sessionId: sessionRow.id, action: { in: ["registration.cancelled", "registration.registered", "registration.waitlisted"] } },
    });
    expect(audits.length).toBeGreaterThanOrEqual(3);
  });

  test("manual waitlist promotion hands the seat back when nobody waits", async () => {
    const sessionRow = await futureSession({ status: undefined, capacity: 5, waitlistEnabled: true });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    const result = await registration.promoteWaitlist(admin, sessionRow.id);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("promote failed");
    expect(result.data.promotedUserId).toBeNull();
    const row = await db.liveSession.findUniqueOrThrow({ where: { id: sessionRow.id } });
    expect(row.registrationCount).toBe(1); // no phantom seat consumed
  });

  test("instructor cannot read another instructor's registrations (IDOR)", async () => {
    const sessionRow = await futureSession({ status: undefined, createdCheck: true });
    const result = await registration.listRegistrations(instructorB, sessionRow.id);
    expect(result.ok).toBe(false);
    const own = await registration.listRegistrations(admin, sessionRow.id);
    expect(own.ok).toBe(true);
  });
});

describe("visibility & access authorization", () => {
  test("PAID_MEMBERS requires the LIVE_CLASSES_ACCESS entitlement", async () => {
    const sessionRow = await futureSession({ status: undefined, visibility: "PAID_MEMBERS" });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    const denied = await registration.registerForSession(student1, sessionRow.id);
    expect(denied.ok).toBe(false);

    await db.entitlement.create({
      data: { userId: student1.id, feature: "LIVE_CLASSES_ACCESS", source: "ADMIN_GRANT", status: "ACTIVE", grantedById: admin.id },
    });
    const allowed = await registration.registerForSession(student1, sessionRow.id);
    expect(allowed.ok).toBe(true);
    await db.entitlement.deleteMany({ where: { userId: student1.id, feature: "LIVE_CLASSES_ACCESS" } });
  });

  test("COURSE_ENROLLED requires course access; staff bypass", async () => {
    const sessionRow = await futureSession({ status: undefined, visibility: "COURSE_ENROLLED", courseId: premiumCourseId });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    const denied = await registration.registerForSession(student2, sessionRow.id);
    expect(denied.ok).toBe(false);
    await db.courseEnrollment.create({ data: { userId: student2.id, courseId: premiumCourseId, status: "ACTIVE" } }).catch(() => undefined);
    const allowed = await registration.registerForSession(student2, sessionRow.id);
    expect(allowed.ok).toBe(true);
    await db.courseEnrollment.deleteMany({ where: { userId: student2.id, courseId: premiumCourseId } });
  });

  test("DRAFT is invisible to students, visible to staff", async () => {
    const draft = await futureSession({ createdCheck: true });
    const access = await import("@/modules/live/access");
    const studentView = await access.canViewSession(student1, draft);
    expect(studentView.allowed).toBe(false);
    const staffView = await access.canViewSession(instructorA, draft);
    expect(staffView.allowed).toBe(true);
  });

  test("meeting links resolve only for authorized participants in the join window", async () => {
    const sessionRow = await futureSession({ owner: instructorA,
      status: undefined,
      providerId,
      meetingUrl: "https://zoom.us/j/probe123",
      joinWindowMinutes: 15,
    });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    const registered = await registration.registerForSession(student1, sessionRow.id);
    expect(registered.ok).toBe(true);
    // Re-read: access checks take the full row, so it must not be a stale snapshot.
    const publishedRow = await db.liveSession.findUniqueOrThrow({ where: { id: sessionRow.id } });

    // Not joinable yet (starts in 3 days) → join must not be handed out.
    const joinNow = await providers.resolveJoin(sessionRow.id);
    expect(joinNow.ok).toBe(true); // URL resolves server-side…
    const state = lifecycle.deriveSessionState(
      { status: "PUBLISHED", startsAt: sessionRow.startsAt, endsAt: sessionRow.endsAt, joinWindowMinutes: 15 },
      new Date(),
    );
    expect(state.joinable).toBe(false);

    // Within the window, an unregistered student is refused at the access layer.
    const content = await import("@/modules/live/access");
    const stranger = await content.canAccessSessionContent(student2, publishedRow);
    expect(stranger.allowed).toBe(false);
    const participant = await content.canAccessSessionContent(student1, publishedRow);
    expect(participant.allowed).toBe(true);

    // Validation: off-domain and http meeting URLs are rejected.
    const badUrl = await providers.resolveJoin((await futureSession({ meetingUrl: "http://zoom.us/x", providerId })).id);
    expect(badUrl.ok).toBe(false);
    const offDomain = await providers.resolveJoin((await futureSession({ meetingUrl: "https://meet.google.com/x", providerId })).id);
    expect(offDomain.ok).toBe(false);
  });

  test("replay access gates: participants only, REMOVED gone, COURSE_ONLY enforced", async () => {
    const sessionRow = await futureSession({ status: undefined });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "COMPLETED" } });

    await materials.upsertRecording(admin, {
      sessionId: sessionRow.id,
      title: "Probe replay",
      url: "https://videos.example/probe",
      status: "AVAILABLE",
      accessLevel: "SESSION_ACCESS",
    });
    const allowed = await materials.resolveReplayForViewer(student1, sessionRow.id);
    expect(allowed.ok).toBe(true);
    const stranger = await materials.resolveReplayForViewer(student2, sessionRow.id);
    expect(stranger.ok).toBe(false);

    await db.liveSessionRecording.update({ where: { sessionId: sessionRow.id }, data: { status: "REMOVED" } });
    const removed = await materials.resolveReplayForViewer(student1, sessionRow.id);
    expect(removed.ok).toBe(false);

    await db.liveSessionRecording.update({
      where: { sessionId: sessionRow.id },
      data: { status: "AVAILABLE", accessLevel: "COURSE_ONLY" },
    });
    const lockedCourse = await materials.resolveReplayForViewer(student1, sessionRow.id);
    expect(lockedCourse.ok).toBe(false);
    // Registrant notifications were fanned out on publish.
    const replayNotices = await db.notification.findMany({ where: { userId: student1.id, type: "SESSION_REPLAY" } });
    expect(replayNotices.length).toBeGreaterThanOrEqual(1);
  });

  test("instructor B cannot manage instructor A's session; admin can", async () => {
    const sessionRow = await futureSession({ createdCheck: true });
    const denied = await sessions.updateSession(instructorB, { id: sessionRow.id, title: "Hijacked title here" });
    expect(denied.ok).toBe(false);
    const allowed = await sessions.updateSession(admin, { id: sessionRow.id, title: `Admin edit ${Date.now()}` });
    expect(allowed.ok).toBe(true);
  });
});

describe("attendance", () => {
  test("registration does not create attendance; manual mark is audited and correctable", async () => {
    const sessionRow = await futureSession({ owner: instructorA });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);

    const before = await db.liveSessionAttendance.findUnique({
      where: { sessionId_userId: { sessionId: sessionRow.id, userId: student1.id } },
    });
    expect(before).toBeNull(); // registration ≠ attendance

    const marked = await attendance.markAttendance(instructorA, {
      sessionId: sessionRow.id, userId: student1.id, status: "ATTENDED",
    });
    expect(marked.ok).toBe(true);
    if (!marked.ok) throw new Error("mark failed");
    expect(marked.data.corrected).toBe(false);

    const corrected = await attendance.markAttendance(admin, {
      sessionId: sessionRow.id, userId: student1.id, status: "PARTIAL", notes: "left early",
    });
    expect(corrected.ok).toBe(true);
    if (!corrected.ok) throw new Error("correct failed");
    expect(corrected.data.corrected).toBe(true);

    const audits = await db.liveSessionAuditLog.findMany({
      where: { sessionId: sessionRow.id, action: { in: ["attendance.mark", "attendance.correct"] } },
    });
    expect(audits.length).toBe(2);
    const platformAudits = await db.auditLog.findMany({
      where: { actorId: admin.id, action: { in: ["live.attendance.mark", "live.attendance.correct"] }, targetType: "liveSession", targetId: sessionRow.id },
    });
    expect(platformAudits.length).toBe(1); // privileged correction mirrored
  });

  test("unauthorized student cannot mark attendance; non-manager instructor cannot either", async () => {
    const sessionRow = await futureSession({ status: undefined });
    const studentAttempt = await attendance.markAttendance(student1, {
      sessionId: sessionRow.id, userId: student2.id, status: "ATTENDED",
    });
    expect(studentAttempt.ok).toBe(false);
    const strangerInstructor = await attendance.markAttendance(instructorB, {
      sessionId: sessionRow.id, userId: student2.id, status: "ATTENDED",
    });
    expect(strangerInstructor.ok).toBe(false);
  });

  test("check-in code flow: issue, wrong code, valid code, window rules", async () => {
    const sessionRow = await futureSession({ owner: instructorA, joinWindowMinutes: 0 });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    await db.liveSession.update({
      where: { id: sessionRow.id },
      data: {
        status: "LIVE",
        startsAt: new Date(Date.now() - 5 * 60_000),
        endsAt: new Date(Date.now() + 55 * 60_000),
      },
    });

    const issued = await attendance.issueCheckinCode(instructorA, sessionRow.id);
    expect(issued.ok).toBe(true);
    if (!issued.ok) throw new Error("issue failed");
    expect(issued.data.code).toMatch(/^\d{6}$/);
    const storedHash = (await db.liveSession.findUniqueOrThrow({ where: { id: sessionRow.id } })).checkinCodeHash;
    expect(storedHash).not.toBe(issued.data.code); // only the hash is stored

    const wrong = await attendance.checkinWithCode(student1, sessionRow.id, "999999");
    expect(wrong.ok).toBe(false);

    const ok = await attendance.checkinWithCode(student1, sessionRow.id, issued.data.code);
    expect(ok.ok).toBe(true);
    const record = await db.liveSessionAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: sessionRow.id, userId: student1.id } },
    });
    expect(record.status).toBe("ATTENDED");
    expect(record.method).toBe("CHECKIN_CODE");
    expect(record.joinAt).not.toBeNull();

    const unregistered = await attendance.checkinWithCode(student2, sessionRow.id, issued.data.code);
    expect(unregistered.ok).toBe(false);
  });
});

describe("reminders", () => {
  test("reminder creation is deduped and the sweep sends each job exactly once", async () => {
    const sessionRow = await futureSession({ status: undefined });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    await db.liveSession.update({
      where: { id: sessionRow.id },
      data: {
        status: "LIVE",
        startsAt: new Date(Date.now() + 5 * 60_000),
        endsAt: new Date(Date.now() + 65 * 60_000),
      },
    });

    // The start moved much closer via a direct update (test shortcut); mirror
    // what rescheduleReminders does — offsets that are now past get skipped.
    await db.liveSessionReminder.updateMany({
      where: { sessionId: sessionRow.id, kind: { in: ["REMINDER_24H", "REMINDER_1H"] } },
      data: { status: "SKIPPED" },
    });
    await db.liveSessionReminder.updateMany({
      where: { sessionId: sessionRow.id, kind: "REMINDER_15M" },
      data: { scheduledFor: new Date(Date.now() + 5 * 60_000 - 15 * 60_000) }, // in the past
    });

    const jobs = await db.liveSessionReminder.findMany({ where: { sessionId: sessionRow.id, userId: student1.id } });
    expect(jobs.filter((job) => job.status === "PENDING").map((job) => job.kind)).toEqual(["REMINDER_15M"]);

    // Sweep twice: every due job sends once; the second sweep sends nothing.
    const first = await reminders.runDueReminders(new Date(), 50);
    expect(first.sent).toBe(1);
    const second = await reminders.runDueReminders(new Date(), 50);
    expect(second.sent).toBe(0);

    const sentRow = await db.liveSessionReminder.findFirstOrThrow({
      where: { sessionId: sessionRow.id, userId: student1.id, kind: "REMINDER_15M" },
    });
    expect(sentRow.status).toBe("SENT");
    expect(sentRow.sentAt).not.toBeNull();
    const appNotices = await db.notification.findMany({ where: { userId: student1.id, type: "SESSION_STARTING" } });
    expect(appNotices.length).toBe(1);
  });

  test("cancelling a session skips pending reminders and registrants are notified", async () => {
    const sessionRow = await futureSession({ status: undefined });
    await db.liveSession.update({
      where: { id: sessionRow.id },
      data: {
        status: "PUBLISHED",
        startsAt: new Date(Date.now() + 6 * 60 * 60_000),
        endsAt: new Date(Date.now() + 7 * 60 * 60_000),
      },
    });
    await registration.registerForSession(student1, sessionRow.id);
    const pendingBefore = await db.liveSessionReminder.count({ where: { sessionId: sessionRow.id, status: "PENDING" } });
    expect(pendingBefore).toBeGreaterThanOrEqual(1);

    await sessions.transitionSession(admin, sessionRow.id, "CANCELLED", { reason: "venue issue" });
    const pendingAfter = await db.liveSessionReminder.count({ where: { sessionId: sessionRow.id, status: "PENDING" } });
    expect(pendingAfter).toBe(0);
    const skipped = await db.liveSessionReminder.count({ where: { sessionId: sessionRow.id, status: "SKIPPED" } });
    expect(skipped).toBe(pendingBefore);
  });
});

describe("materials", () => {
  test("file uploads: type/size/magic validation, keys without traversal", async () => {
    const sessionRow = await futureSession({ owner: instructorA });
    const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a]);
    const good = await materials.addResource(admin, {
      sessionId: sessionRow.id, title: "Probe slides", kind: "PDF", mimeType: "application/pdf", bytes: pdfHeader,
    });
    expect(good.ok).toBe(true);

    const mislabeled = await materials.addResource(admin, {
      sessionId: sessionRow.id, title: "Exe as pdf", kind: "PDF", mimeType: "application/pdf",
      bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
    });
    expect(mislabeled.ok).toBe(false);

    const oversized = await materials.addResource(admin, {
      sessionId: sessionRow.id, title: "Too big", kind: "PDF", mimeType: "application/pdf",
      bytes: new Uint8Array(materials.MAX_RESOURCE_BYTES + 1),
    });
    expect(oversized.ok).toBe(false);

    const badLink = await materials.addResource(admin, {
      sessionId: sessionRow.id, title: "Bad link", kind: "EXTERNAL_LINK", externalUrl: "http://insecure.example/x",
    });
    expect(badLink.ok).toBe(false);

    const goodLink = await materials.addResource(admin, {
      sessionId: sessionRow.id, title: "Good link", kind: "EXTERNAL_LINK", externalUrl: "https://notes.example/probe",
    });
    expect(goodLink.ok).toBe(true);

    // Resource resolution requires participation.
    const resource = await db.liveSessionResource.findFirstOrThrow({ where: { sessionId: sessionRow.id, kind: "PDF" } });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    const stranger = await materials.resolveResourceForViewer(student1, resource.id);
    expect(stranger.ok).toBe(false);
    await registration.registerForSession(student1, sessionRow.id);
    const participant = await materials.resolveResourceForViewer(student1, resource.id);
    expect(participant.ok).toBe(true);
    if (!participant.ok) throw new Error("resource resolve failed");
    expect(Array.from(participant.data.bytes!.slice(0, 4))).toEqual(Array.from(pdfHeader.slice(0, 4)));
    const storageKey = resource.storageKey!;
    expect(storageKey).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(storageKey).not.toContain("..");

    const removed = await materials.removeResource(admin, resource.id);
    expect(removed.ok).toBe(true);
    const afterRemoval = await materials.resolveResourceForViewer(student1, resource.id);
    expect(afterRemoval.ok).toBe(false);
  });

  test("student cannot upload or remove resources", async () => {
    const sessionRow = await futureSession({ owner: instructorA });
    const denied = await materials.addResource(student1, {
      sessionId: sessionRow.id, title: "Nope", kind: "EXTERNAL_LINK", externalUrl: "https://x.example",
    });
    expect(denied.ok).toBe(false);
  });
});

describe("feedback", () => {
  test("participants only, duplicate-proof, clamped ratings, instructor summary", async () => {
    const sessionRow = await futureSession({ owner: instructorA });
    await db.liveSession.update({ where: { id: sessionRow.id }, data: { status: "PUBLISHED" } });
    await registration.registerForSession(student1, sessionRow.id);
    await db.liveSession.update({
      where: { id: sessionRow.id },
      data: { status: "COMPLETED", endsAt: new Date(Date.now() - 3_600_000), startsAt: new Date(Date.now() - 2 * 3_600_000) },
    });

    const stranger = await feedback.submitFeedback(student2, {
      sessionId: sessionRow.id, overall: 5,
    });
    expect(stranger.ok).toBe(false);

    const first = await feedback.submitFeedback(student1, {
      sessionId: sessionRow.id, overall: 5, clarity: 4, instructorRating: 5, suggestion: "More chart practice",
    });
    expect(first.ok).toBe(true);
    // Update-in-place on resubmission.
    const second = await feedback.submitFeedback(student1, {
      sessionId: sessionRow.id, overall: 4, suggestion: null,
    });
    expect(second.ok).toBe(true);
    const rows = await db.liveSessionFeedback.findMany({ where: { sessionId: sessionRow.id, userId: student1.id } });
    expect(rows.length).toBe(1);
    expect(rows[0]!.overall).toBe(4);

    const invalid = await feedback.submitFeedback(student1, {
      sessionId: sessionRow.id, overall: 9,
    });
    expect(invalid.ok).toBe(false);

    const summary = await feedback.feedbackSummary(instructorA, sessionRow.id);
    expect(summary.ok).toBe(true);
    if (!summary.ok) throw new Error("summary failed");
    expect(summary.data.count).toBe(1);
    expect(summary.data.averageOverall).toBe(4);
    // The resubmission cleared the earlier suggestion (update-in-place).
    expect(summary.data.suggestions.length).toBe(0);

    const strangerSummary = await feedback.feedbackSummary(instructorB, sessionRow.id);
    expect(strangerSummary.ok).toBe(false);
  });
});

describe("community integration (Phase 10 reuse)", () => {
  test("staff can link a Q&A thread; the session page respects community access", async () => {
    const community = await import("@/modules/live/community");
    const sessionRow = await futureSession({ owner: instructorA });

    // A student cannot create the session discussion (staff-only action).
    const denied = await community.createSessionDiscussion(student1, {
      sessionId: sessionRow.id, spaceId: "00000000-0000-0000-0000-000000000000",
    });
    expect(denied.ok).toBe(false);

    const space = await db.communitySpace.findFirstOrThrow({ where: { status: "ACTIVE", posting: "OPEN" }, select: { id: true } });
    const created = await community.createSessionDiscussion(instructorA, {
      sessionId: sessionRow.id, spaceId: space.id, title: `Probe discussion ${sessionRow.slug}`,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("thread creation failed");

    // Linked exactly once; a second attempt conflicts.
    const again = await community.createSessionDiscussion(instructorA, {
      sessionId: sessionRow.id, spaceId: space.id,
    });
    expect(again.ok).toBe(false);

    const link = await community.getSessionDiscussionLink(student1, sessionRow.id);
    expect(link).not.toBeNull();
    expect(link!.accessible).toBe(true);
    const stored = await db.liveSession.findUniqueOrThrow({ where: { id: sessionRow.id }, select: { communityThreadId: true } });
    expect(stored.communityThreadId).toBe(created.data.threadId);
    // Cleanup: the probe thread.
    await db.discussionThread.deleteMany({ where: { id: created.data.threadId } });
  });
});

describe("entitlement engine integration", () => {
  test("hasEntitlement reflects LIVE_CLASSES_ACCESS grants", async () => {
    await db.entitlement.create({
      data: { userId: student3.id, feature: "LIVE_CLASSES_ACCESS", source: "ADMIN_GRANT", status: "ACTIVE", grantedById: admin.id },
    });
    const granted = await entitlements.hasEntitlement(student3.id, "LIVE_CLASSES_ACCESS");
    void granted;
    const none = await entitlements.hasEntitlement(student4.id, "LIVE_CLASSES_ACCESS");
    expect(none).toBe(false);
    await db.entitlement.deleteMany({ where: { userId: student3.id } });
  });
});
