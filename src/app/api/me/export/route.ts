import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { logger } from "@/lib/logger";

/**
 * Phase 15 — personal data export (privacy). A signed-in user can download
 * their own records as JSON. Only the requester's data is included; mentorship
 * notes authored ABOUT the user by others are excluded until a qualified legal
 * review defines the correct disclosure policy. The export action is audited.
 */
const log = logger.child("privacy:export");

export async function GET() {
  const user = await requireAuthenticatedUser("/settings");
  try {
    const [profile, enrollments, certificates, journalAccounts, conversations, communityThreads, notifications, subscriptions] = await Promise.all([
      db.user.findUnique({
        where: { id: user.id },
        select: { id: true, email: true, name: true, role: true, createdAt: true, emailVerified: true, profile: true, preferences: true },
      }),
      db.courseEnrollment.findMany({ where: { userId: user.id }, select: { courseId: true, status: true, progress: true, enrolledAt: true, completedAt: true } }),
      db.certificate.findMany({ where: { userId: user.id }, select: { verificationId: true, courseTitle: true, issuedAt: true } }),
      [] as { id: string; label: string }[], // journal trades export intentionally excluded (large; available per-account in-app)
      db.aIJournalConversation.findMany({ where: { userId: user.id }, select: { id: true, title: true, createdAt: true }, take: 200 }),
      db.discussionThread.findMany({ where: { authorId: user.id }, select: { id: true, title: true, createdAt: true }, take: 200 }),
      db.notification.findMany({ where: { userId: user.id }, select: { title: true, type: true, createdAt: true, readAt: true }, take: 200 }),
      db.subscription.findMany({ where: { userId: user.id }, select: { status: true, createdAt: true, planId: true } }),
    ]);

    await writeAudit({
      actorId: user.id, actorEmail: user.email,
      action: "privacy.data_exported", targetType: "user", targetId: user.id,
      metadata: { sections: ["profile", "enrollments", "certificates", "ai_journal_conversations", "community", "notifications", "subscriptions"] },
    });

    const payload = {
      exportedAt: new Date().toISOString(),
      subject: { id: user.id, email: user.email },
      profile, enrollments, certificates, journalAccounts, conversations, communityThreads, notifications, subscriptions,
    };
    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="nazbeen-data-export-${new Date().toISOString().slice(0, 10)}.json"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    log.error("data export failed", { error: String(error) });
    return NextResponse.json({ error: "Export failed (details withheld)" }, { status: 500 });
  }
}
