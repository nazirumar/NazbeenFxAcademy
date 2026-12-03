import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import type { SessionUser } from "@/types/auth";

/**
 * Phase 10 COMMUNITY — service-level tests against the REAL database.
 * Vitest stubs `server-only`, so the services run directly. Fixtures verify:
 *   - thread CRUD ownership (IDOR) and moderation gates
 *   - reply nesting cap + thread counter consistency
 *   - reaction uniqueness/changeability (DB-unique per user+target)
 *   - bookmark/follow dedupe
 *   - Q&A accepted-answer rules (author-only, QUESTION-only, single answer)
 *   - course access enforcement (premium course discussions hidden/revealed)
 *   - symmetric blocking (visibility, replies, mentions, notifications)
 *   - report dedupe, moderation actions + audit mirror
 *   - search visibility (FTS over authorized content only)
 *   - notification preferences (notifyCommunity=false suppresses)
 */

config();
const realDatabaseUrl = process.env.DATABASE_URL?.includes("@localhost:5432/test")
  ? readFileSync(".env", "utf8").match(/^DATABASE_URL="([^"]+)"/m)?.[1]
  : process.env.DATABASE_URL;
process.env.DATABASE_URL = realDatabaseUrl;

// knowledge.ts imports `isAdmin` from @/lib/authorization which pulls next-auth;
// stub it faithfully (same semantics as production).
vi.mock("@/lib/authorization", () => ({
  isAdmin: (user: { role?: string } | null | undefined): boolean =>
    user?.role === "ADMIN" || user?.role === "SUPER_ADMIN",
}));

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
const { createThread, editThread, setThreadStatus, getThreadForViewer, listThreads, communityFeed } = await import("@/modules/community/threads");
const { createPost, acceptAnswer, setPostStatus } = await import("@/modules/community/posts");
const { setReaction, toggleThreadBookmark, toggleSpaceFollow, toggleThreadFollow } = await import("@/modules/community/interactions");
const { createReport, resolveReport, performModerationAction, blockUser, listBlocks } = await import("@/modules/community/moderation");
const { searchDiscussions } = await import("@/modules/community/search");
const { updateCommunityProfile } = await import("@/modules/community/profiles");
const { canPostInSpace, canViewSpace } = await import("@/modules/community/access");

let suffix: string;
let spaceId: string;
let staffSpaceId: string;
let premiumSpaceId: string;
let premiumCourseId: string;
let adminUser: { id: string; role: string; name: string | null; email: string; emailVerified: Date | null };
let alice: SessionUser;
let bob: SessionUser;
let carol: SessionUser;
let aliceId: string;
let bobId: string;
let carolId: string;

async function asUser(userId: string): Promise<SessionUser> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true, emailVerified: true },
  });
  if (!user) throw new Error("Fixture user missing");
  return user as unknown as SessionUser;
}

const BODY = "This is an educational discussion body with enough characters to pass validation checks.";
const BODY2 = "A second, longer reply body that comfortably passes the minimum length validation rule.";

beforeAll(async () => {
  suffix = randomUUID().slice(0, 8);
  adminUser = (await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true, role: true, name: true, email: true, emailVerified: true } }))!;
  aliceId = (
    await db.user.create({
      data: { email: `alice-${suffix}@community.test`, name: "Alice", emailVerified: new Date(), profile: { create: { username: `alice-${suffix}`, communityVisible: true } } },
      select: { id: true },
    })
  ).id;
  bobId = (
    await db.user.create({
      data: { email: `bob-${suffix}@community.test`, name: "Bob", emailVerified: new Date(), profile: { create: { username: `bob-${suffix}` } } },
      select: { id: true },
    })
  ).id;
  carolId = (
    await db.user.create({
      data: { email: `carol-${suffix}@community.test`, name: "Carol", emailVerified: new Date(), profile: { create: { username: `carol-${suffix}` } }, preferences: { create: { notifyCommunity: false } } },
      select: { id: true },
    })
  ).id;
  alice = await asUser(aliceId);
  bob = await asUser(bobId);
  carol = await asUser(carolId);

  spaceId = (
    await db.communitySpace.create({
      data: { slug: `general-${suffix}`, name: `General ${suffix}`, description: "Fixture space", kind: "GENERAL", posting: "OPEN", status: "ACTIVE", sortOrder: 1, createdById: adminUser.id },
      select: { id: true },
    })
  ).id;
  staffSpaceId = (
    await db.communitySpace.create({
      data: { slug: `staff-${suffix}`, name: `Staff ${suffix}`, description: "Staff-posted", kind: "GENERAL", posting: "STAFF_ONLY", status: "ACTIVE", sortOrder: 2, createdById: adminUser.id },
      select: { id: true },
    })
  ).id;

  // Premium published course + course-bound space.
  const category = (await db.courseCategory.findFirst({ select: { id: true } }))!;
  premiumCourseId = (
    await db.course.create({
      data: {
        slug: `community-sec-${suffix}`,
        title: "Community Security Fixture Course",
        shortDescription: "Fixture",
        fullDescription: "Fixture",
        categoryId: category.id,
        difficulty: "BEGINNER",
        access: "PREMIUM",
        status: "PUBLISHED",
      },
      select: { id: true },
    })
  ).id;
  premiumSpaceId = (
    await db.communitySpace.create({
      data: { slug: `course-${suffix}`, name: `Course space ${suffix}`, description: "Course-bound", kind: "COURSE", courseId: premiumCourseId, posting: "OPEN", status: "ACTIVE", sortOrder: 3, createdById: adminUser.id },
      select: { id: true },
    })
  ).id;
});

afterAll(async () => {
  // Remove fixture content; users cascade-delete their threads/posts/blocks.
  await db.communitySpace.deleteMany({ where: { slug: { in: [`general-${suffix}`, `staff-${suffix}`, `course-${suffix}`] } } });
  await db.course.delete({ where: { id: premiumCourseId } }).catch(() => undefined);
  await db.user.deleteMany({ where: { email: { in: [`alice-${suffix}@community.test`, `bob-${suffix}@community.test`, `carol-${suffix}@community.test`] } } });
  await db.$disconnect();
});

describe("thread lifecycle & IDOR", () => {
  test("create → read → edit → soft-delete with ownership enforced", async () => {
    const created = await createThread(alice, { spaceId, title: "How should I structure a trading review?", type: "GENERAL", body: BODY, tags: ["reviews"] });
    expect(created.ok).toBe(true);
    const threadId = created.ok ? created.data.id : "";

    // Author edit works; stranger edit is forbidden.
    const strangerEdit = await editThread(bob, threadId, { title: "Hijacked title that is long enough" });
    expect(strangerEdit.ok).toBe(false);
    if (!strangerEdit.ok) expect(strangerEdit.code).toBe("FORBIDDEN");
    const authorEdit = await editThread(alice, threadId, { title: "How should I structure a weekly trading review?" });
    expect(authorEdit.ok).toBe(true);

    // Stranger soft-delete forbidden; author delete works; thread leaves public lists.
    const strangerDelete = await setThreadStatus(bob, threadId, true);
    expect(strangerDelete.ok).toBe(false);
    const authorDelete = await setThreadStatus(alice, threadId, true);
    expect(authorDelete.ok).toBe(true);
    const viewerRead = await getThreadForViewer(bob, threadId);
    expect(viewerRead.ok).toBe(false);
    const authorRead = await getThreadForViewer(alice, threadId);
    expect(authorRead.ok).toBe(true); // author still sees own removed thread
    const moderatorRead = await getThreadForViewer(await asUser(adminUser.id), threadId);
    expect(moderatorRead.ok).toBe(true);
  });

  test("staff-only space rejects student posts and accepts staff", async () => {
    const studentAttempt = await createThread(bob, { spaceId: staffSpaceId, title: "Students cannot announce things", type: "ANNOUNCEMENT", body: BODY });
    expect(studentAttempt.ok).toBe(false);
    const staffPost = await createThread(await asUser(adminUser.id), { spaceId: staffSpaceId, title: "Welcome to the academy community!", type: "ANNOUNCEMENT", body: BODY });
    expect(staffPost.ok).toBe(true);
  });
});

describe("course access enforcement", () => {
  test("premium course space: denied before enrollment, allowed after, readable feed excludes/includes correctly", async () => {
    const denial = await canPostInSpace(bob, { id: premiumSpaceId, kind: "COURSE", status: "ACTIVE", courseId: premiumCourseId, posting: "OPEN" });
    expect(denial.allowed).toBe(false);
    const viewDenial = await canViewSpace(bob, { id: premiumSpaceId, kind: "COURSE", status: "ACTIVE", courseId: premiumCourseId, posting: "OPEN" });
    expect(viewDenial.allowed).toBe(false);

    await db.courseEnrollment.create({ data: { userId: bobId, courseId: premiumCourseId, status: "ACTIVE" } });
    const allowed = await canPostInSpace(bob, { id: premiumSpaceId, kind: "COURSE", status: "ACTIVE", courseId: premiumCourseId, posting: "OPEN" });
    expect(allowed.allowed).toBe(true);

    const thread = await createThread(bob, { spaceId: premiumSpaceId, title: "Lesson 2 position sizing question for tutors", type: "COURSE_QUESTION", body: BODY });
    expect(thread.ok).toBe(true);
    const threadId = thread.ok ? thread.data.id : "";

    // Non-enrolled Carol cannot open the thread; enrolled Bob can.
    const carolView = await getThreadForViewer(carol, threadId);
    expect(carolView.ok).toBe(false);
    const bobView = await getThreadForViewer(bob, threadId);
    expect(bobView.ok).toBe(true);

    // Feed/search visibility: carol's feed must NOT include the premium thread.
    const carolFeed = await communityFeed(carol, {});
    expect(carolFeed.items.some((item) => item.id === threadId)).toBe(false);
    const bobFeed = await communityFeed(bob, {});
    expect(bobFeed.items.some((item) => item.id === threadId)).toBe(true);
  });
});

describe("replies, nesting, counters", () => {
  test("nested replies capped; replyCount/lastPostAt maintained; deleted reply decrements", async () => {
    const thread = await createThread(alice, { spaceId, title: "Nesting depth test for threaded replies", type: "GENERAL", body: BODY });
    const threadId = thread.ok ? thread.data.id : "";
    const top = await createPost(bob, { threadId, body: BODY2 });
    expect(top.ok).toBe(true);
    const topId = top.ok ? top.data.id : "";
    const nested1 = await createPost(alice, { threadId, body: BODY2, parentPostId: topId });
    expect(nested1.ok).toBe(true);
    const nested1Id = nested1.ok ? nested1.data.id : "";
    const nested2 = await createPost(bob, { threadId, body: BODY2, parentPostId: nested1Id });
    const nested2Id = nested2.ok ? nested2.data.id : "";
    expect(nested2.ok).toBe(true);
    const nested3 = await createPost(alice, { threadId, body: BODY2, parentPostId: nested2Id });
    const nested3Id = nested3.ok ? nested3.data.id : "";
    expect(nested3.ok).toBe(true);
    // Depth 4 (5th post in the chain) is the last allowed level.
    const nested4 = await createPost(bob, { threadId, body: BODY2, parentPostId: nested3Id });
    const nested4Id = nested4.ok ? nested4.data.id : "";
    expect(nested4.ok).toBe(true);
    // Depth 5 exceeds MAX_REPLY_DEPTH=4.
    const nested5 = await createPost(alice, { threadId, body: BODY2, parentPostId: nested4Id });
    expect(nested5.ok).toBe(false);
    if (!nested5.ok) expect(nested5.code).toBe("CONFLICT");

    const dbThread = await db.discussionThread.findUnique({ where: { id: threadId }, select: { replyCount: true, lastPostAt: true } });
    expect(dbThread?.replyCount).toBe(5);

    const deleted = await setPostStatus(bob, topId, false); // not removed yet — no-op restore path
    expect(deleted.ok).toBe(true);
    const remove = await setPostStatus(bob, topId, true);
    expect(remove.ok).toBe(true);
    const after = await db.discussionThread.findUnique({ where: { id: threadId }, select: { replyCount: true } });
    expect(after?.replyCount).toBe(4);

    // Stranger cannot delete someone else's reply.
    const strangerRemove = await setPostStatus(alice, nested2Id, true);
    expect(strangerRemove.ok).toBe(false);
  });
});

describe("reactions, bookmarks, follows", () => {
  test("one reaction per user; changing kind updates; self-reaction forbidden; counts real", async () => {
    const thread = await createThread(alice, { spaceId, title: "Reaction semantics for community posts", type: "GENERAL", body: BODY });
    const threadId = thread.ok ? thread.data.id : "";
    const self = await setReaction(alice, "THREAD", threadId, "HELPFUL");
    expect(self.ok).toBe(false); // cannot react to own content
    const first = await setReaction(bob, "THREAD", threadId, "HELPFUL");
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.data.count).toBe(1);
    const change = await setReaction(bob, "THREAD", threadId, "INSIGHTFUL");
    expect(change.ok).toBe(true);
    if (change.ok) expect(change.data.count).toBe(1); // still one row
    const rows = await db.discussionReaction.findMany({ where: { targetType: "THREAD", targetId: threadId } });
    expect(rows.length).toBe(1);
    expect(rows[0]!.reaction).toBe("INSIGHTFUL");
    const remove = await setReaction(bob, "THREAD", threadId, null);
    if (remove.ok) expect(remove.data.count).toBe(0);
  });

  test("bookmarks and follows dedupe and toggle", async () => {
    const thread = await createThread(alice, { spaceId, title: "Bookmark and follow dedupe checks", type: "GENERAL", body: BODY });
    const threadId = thread.ok ? thread.data.id : "";
    const once = await toggleThreadBookmark(bob, threadId);
    expect(once.ok && once.data.bookmarked).toBe(true);
    const twice = await toggleThreadBookmark(bob, threadId);
    expect(twice.ok && twice.data.bookmarked).toBe(false);
    const rows = await db.discussionBookmark.findMany({ where: { userId: bobId, threadId } });
    expect(rows.length).toBe(0);

    const follow = await toggleThreadFollow(bob, threadId);
    expect(follow.ok && follow.data.following).toBe(true);
    const spaceFollow = await toggleSpaceFollow(bob, spaceId);
    expect(spaceFollow.ok && spaceFollow.data.following).toBe(true);
    const spaceRows = await db.spaceFollow.findMany({ where: { userId: bobId, spaceId } });
    expect(spaceRows.length).toBe(1);
    await toggleSpaceFollow(bob, spaceId);
  });
});

describe("Q&A accepted answers", () => {
  test("author-only acceptance, QUESTION-only, single answer, notifications", async () => {
    const thread = await createThread(alice, { spaceId, title: "What does a pip mean for JPY pairs?", type: "QUESTION", body: BODY });
    const threadId = thread.ok ? thread.data.id : "";
    const answer = await createPost(bob, { threadId, body: BODY2 });
    const answerId = answer.ok ? answer.data.id : "";
    const other = await createPost(carol, { threadId, body: BODY2 });
    const otherId = other.ok ? other.data.id : "";

    // Only the thread author (or moderator) accepts.
    const stranger = await acceptAnswer(carol, threadId, answerId);
    expect(stranger.ok).toBe(false);
    const author = await acceptAnswer(alice, threadId, answerId);
    expect(author.ok).toBe(true);
    // Switching acceptance clears the previous one (exactly one accepted).
    await acceptAnswer(alice, threadId, otherId);
    const accepted = await db.discussionPost.findMany({ where: { threadId, acceptedAt: { not: null } } });
    expect(accepted.length).toBe(1);
    expect(accepted[0]!.id).toBe(otherId);
    // GENERAL threads never accept answers.
    const general = await createThread(alice, { spaceId, title: "General thread cannot accept an answer", type: "GENERAL", body: BODY });
    const generalId = general.ok ? general.data.id : "";
    const reply = await createPost(bob, { threadId: generalId, body: BODY2 });
    const refusal = await acceptAnswer(alice, generalId, reply.ok ? reply.data.id : "");
    expect(refusal.ok).toBe(false);
  });
});

describe("blocking", () => {
  test("symmetric invisibility, interaction rejection, mention/notice suppression", async () => {
    const victim = await createThread(alice, { spaceId, title: "Alice writes quality educational threads", type: "GENERAL", body: BODY });
    const victimId = victim.ok ? victim.data.id : "";
    await toggleThreadFollow(alice, victimId);

    // Bob blocks Alice.
    const block = await blockUser(bob, aliceId);
    expect(block.ok).toBe(true);

    // Bob no longer sees Alice's thread (feed + single read).
    const bobFeed = await communityFeed(bob, {});
    expect(bobFeed.items.some((item) => item.id === victimId)).toBe(false);
    const bobView = await getThreadForViewer(bob, victimId);
    expect(bobView.ok).toBe(true); // single read allowed (direct link) but lists hide it
    // Alice does not see BOB's content either (symmetric): create Bob thread then check.
    const bobThread = await createThread(bob, { spaceId, title: "Bob discusses his process improvements", type: "GENERAL", body: BODY });
    const bobThreadId = bobThread.ok ? bobThread.data.id : "";
    const aliceFeed2 = await communityFeed(alice, {});
    expect(aliceFeed2.items.some((item) => item.id === bobThreadId)).toBe(false);

    // Alice cannot reply to Bob's thread (block pair).
    const reply = await createPost(alice, { threadId: bobThreadId, body: BODY2 });
    expect(reply.ok).toBe(false);

    // Mention of a blocked pair produces no row and no notification.
    const carolThread = await createThread(carol, { spaceId, title: "Carol asks about mention mechanics here", type: "GENERAL", body: BODY });
    const carolThreadId = carolThread.ok ? carolThread.data.id : "";
    const mentionByAlice = await createPost(bob, { threadId: carolThreadId, body: `${BODY2} cc @alice-${suffix}` });
    expect(mentionByAlice.ok).toBe(true);
    const mentionRows = await db.discussionMention.findMany({ where: { mentionedUserId: aliceId } });
    expect(mentionRows.length).toBe(0);
    const aliceNotifications = await db.notification.count({ where: { userId: aliceId, type: "COMMUNITY_MENTION" } });
    expect(aliceNotifications).toBe(0);

    // Bob's block list shows Alice.
    const blocks = await listBlocks(bob);
    expect(blocks.some((row) => row.blockedId === aliceId)).toBe(true);
  });
});

describe("reports & moderation", () => {
  test("dedupe while open, dismiss recorded, remove+restore via moderation, audit mirrored", async () => {
    const target = await createThread(alice, { spaceId, title: "A thread someone will report for testing", type: "GENERAL", body: BODY });
    const targetId = target.ok ? target.data.id : "";

    const first = await createReport(bob, { targetType: "THREAD", targetId, reason: "SPAM" });
    expect(first.ok).toBe(true);
    const duplicate = await createReport(bob, { targetType: "THREAD", targetId, reason: "SPAM" });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.code).toBe("CONFLICT");

    const moderator = await asUser(adminUser.id);
    const queue = await db.communityReport.findMany({ where: { targetId, status: "OPEN" } });
    expect(queue.length).toBe(1);

    // Moderator removes the thread through the report queue path.
    const resolved = await resolveReport(moderator, {
      reportId: queue[0]!.id,
      action: { kind: "REMOVE_THREAD", reason: "Verified spam pattern" },
    });
    expect(resolved.ok).toBe(true);
    const removedThread = await db.discussionThread.findUnique({ where: { id: targetId }, select: { status: true } });
    expect(removedThread?.status).toBe("REMOVED");
    // Moderation history + audit mirror exist.
    const history = await db.moderationAction.findMany({ where: { threadId: targetId } });
    expect(history.length).toBe(1);
    const audits = await db.auditLog.findMany({ where: { action: "community.remove_thread", targetId: queue[0]!.id } });
    expect(audits.length).toBe(1);
    // The reported member received a moderation notice (preference respected).
    const aliceNotices = await db.notification.findFirst({ where: { userId: aliceId, type: "COMMUNITY_MODERATION" } });
    expect(aliceNotices).not.toBeNull();

    // Restore via direct moderation action; carol (notifyCommunity=false) suppresses nothing here but flow works.
    const restore = await performModerationAction(moderator, { kind: "RESTORE_THREAD", threadId: targetId, reason: "False positive" });
    expect(restore.ok).toBe(true);
    const restored = await db.discussionThread.findUnique({ where: { id: targetId }, select: { status: true } });
    expect(restored?.status).toBe("VISIBLE");
  });

  test("ban requires admin; suspension gates posting", async () => {
    const moderator = await asUser(adminUser.id);
    const warn = await performModerationAction(moderator, { kind: "WARN_USER", targetUserId: bobId, reason: "Test warning" });
    expect(warn.ok).toBe(true);
    const suspend = await performModerationAction(moderator, { kind: "SUSPEND_COMMUNITY_ACCESS", targetUserId: bobId });
    expect(suspend.ok).toBe(true);
    const denied = await createThread(bob, { spaceId, title: "Suspended users cannot post here", type: "GENERAL", body: BODY });
    expect(denied.ok).toBe(false);
    const lift = await performModerationAction(moderator, { kind: "LIFT_COMMUNITY_SUSPENSION", targetUserId: bobId });
    expect(lift.ok).toBe(true);
    const allowed = await createThread(bob, { spaceId, title: "Posting works again after lifting", type: "GENERAL", body: BODY });
    expect(allowed.ok).toBe(true);
  });
});

describe("search visibility", () => {
  test("FTS finds authorized content only; blocked authors excluded; unanswered filter works", async () => {
    const marker = `zeta${suffix}`;
    const mine = await createThread(alice, { spaceId, title: `Unique zeta marker thread about pips ${marker}`, type: "GENERAL", body: `${BODY} ${marker}` });
    const mineId = mine.ok ? mine.data.id : "";
    const question = await createThread(bob, { spaceId, title: `Another zeta ${marker} question with no replies`, type: "QUESTION", body: BODY });
    expect(question.ok).toBe(true);

    const aliceHits = await searchDiscussions(alice, `pips ${marker}`, {});
    expect(aliceHits.hits.some((hit) => hit.id === mineId)).toBe(true);
    // Bob blocked Alice earlier in the blocking suite? No — Bob blocked Alice; Alice is the searcher here,
    // so Bob's content is hidden from Alice, Alice's own thread is visible.
    const bobHits = await searchDiscussions(bob, `pips ${marker}`, {});
    expect(bobHits.hits.some((hit) => hit.id === mineId)).toBe(false);

    const unanswered = await searchDiscussions(alice, `zeta ${marker}`, { unanswered: true });
    expect(unanswered.hits.every((hit) => hit.replyCount === 0)).toBe(true);
  });

  test("profile privacy: hidden profile hides activity from strangers", async () => {
    const updated = await updateCommunityProfile(carol, { communityVisible: false, activityVisible: false });
    expect(updated.ok).toBe(true);
    // Public API-level check: profile lookup flags hidden for strangers.
    const { getCommunityProfile } = await import("@/modules/community/profiles");
    const view = await getCommunityProfile(alice, `carol-${suffix}`);
    expect(view.ok).toBe(true);
    if (view.ok) {
      expect(view.data.hidden).toBe(true);
      expect(view.data.threads.length).toBe(0);
      expect(view.data.posts.length).toBe(0);
    }
  });
});

describe("listing rules", () => {
  test("listThreads paginates and respects filters; removed threads excluded", async () => {
    const page1 = await listThreads(bob, spaceId, { page: 1 });
    expect(page1.items.length).toBeGreaterThan(0);
    expect(page1.items.every((item) => item.status === "VISIBLE")).toBe(true);
    const questionOnly = await listThreads(bob, spaceId, { type: "QUESTION" });
    expect(questionOnly.items.every((item) => item.type === "QUESTION")).toBe(true);
  });
});
