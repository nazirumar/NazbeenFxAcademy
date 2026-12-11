import "server-only";
import { db } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/app-url";
import { logger } from "@/lib/logger";
import {
  escapeTelegramHtml,
  formatUtc,
  getTelegramConfiguration,
  relativeTime,
} from "@/lib/telegram";

/**
 * Read-only Telegram commands for the configured owner chat.
 *
 * Replies are aggregates and links: no member emails, message bodies or
 * secrets are copied into Telegram. Every number is queried from the database
 * at reply time — nothing is cached, estimated or simulated.
 */

const log = logger.child("telegram:commands");

export type TelegramCommand = "help" | "status" | "stats" | "messages" | "activity" | "unknown";

/**
 * Extracts a bot command from message text. Handles `/cmd`, `/cmd@BotName`
 * and trailing arguments; `null` means the text is not a command at all.
 */
export function parseTelegramCommand(text: string): TelegramCommand | null {
  const match = /^\/([A-Za-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s|$)/.exec(text.trim());
  if (!match) return null;
  switch (match[1]!.toLowerCase()) {
    case "start":
    case "help":
      return "help";
    case "status":
      return "status";
    case "stats":
      return "stats";
    case "messages":
      return "messages";
    case "activity":
      return "activity";
    default:
      return "unknown";
  }
}

function adminUrl(path: string): string {
  return `${getAppBaseUrl()}${path}`;
}

function humanDuration(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function helpText(): string {
  const { chatId } = getTelegramConfiguration();
  return [
    "<b>Nazbeen Academy bot</b>",
    "",
    "Available commands:",
    "/status — database, uptime and counters that need attention",
    "/stats — 30-day activity and revenue summary",
    "/messages — newest unanswered contact messages",
    "/activity — latest security events",
    "/help — this message",
    "",
    chatId ? `This chat is the configured owner chat (${escapeTelegramHtml(chatId)}).` : "",
    `Admin: ${adminUrl("/admin")}`,
    "",
    "Replies only go to the configured owner chat; other chats are ignored.",
  ]
    .filter((line, index, all) => !(line === "" && all[index - 1] === ""))
    .join("\n");
}

async function statusText(): Promise<string> {
  let database = "unreachable";
  try {
    await db.$queryRaw`SELECT 1`;
    database = "healthy";
  } catch {
    // Reported truthfully below; no internals.
  }

  const lines = [
    "<b>Platform status</b>",
    `Database: ${database}`,
    `Process uptime: ${humanDuration(Math.floor(process.uptime()))}`,
  ];

  if (database === "healthy") {
    const since = new Date(Date.now() - 86_400_000);
    const [
      users,
      activeUsers,
      newUsers,
      publishedCourses,
      newMessages,
      pendingApplications,
      latestSignup,
    ] = await Promise.all([
      db.user.count(),
      db.user.count({ where: { status: "ACTIVE" } }),
      db.user.count({ where: { createdAt: { gte: since } } }),
      db.course.count({ where: { status: "PUBLISHED" } }),
      db.contactMessage.count({ where: { status: "NEW" } }),
      db.instructorApplication.count({
        where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
      }),
      db.user.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    ]);
    lines.push(
      "",
      `Users: ${users} (${activeUsers} active) · ${newUsers} new in 24h`,
      latestSignup
        ? `Latest signup: ${relativeTime(latestSignup.createdAt)}`
        : "Latest signup: none",
      `Published courses: ${publishedCourses}`,
      `Contact messages unanswered: ${newMessages}`,
      `Instructor applications to review: ${pendingApplications}`,
    );
  }

  lines.push("", `Checked ${formatUtc(new Date())}`);
  return lines.join("\n");
}

function formatMoney(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

async function statsText(): Promise<string> {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [newUsers, lessonsCompleted, quizAttempts, trades, studyTime, subscriptions, payments] =
    await Promise.all([
      db.user.count({ where: { createdAt: { gte: since } } }),
      db.lessonProgress.count({ where: { completedAt: { gte: since } } }),
      db.quizAttempt.count({ where: { startedAt: { gte: since } } }),
      db.journalTrade.count({ where: { createdAt: { gte: since } } }),
      db.studySession.aggregate({
        where: { startedAt: { gte: since } },
        _sum: { durationSeconds: true },
      }),
      db.subscription.count({ where: { status: "ACTIVE" } }),
      db.payment.findMany({
        where: { status: "SUCCESS", createdAt: { gte: since } },
        select: { amountPaidMinor: true, amountMinor: true, currency: true },
      }),
    ]);

  const revenue = new Map<string, number>();
  for (const payment of payments) {
    const amount = payment.amountPaidMinor ?? payment.amountMinor;
    revenue.set(payment.currency, (revenue.get(payment.currency) ?? 0) + amount);
  }
  const revenueLine =
    revenue.size === 0
      ? "Revenue: no successful payments in 30 days"
      : `Revenue: ${[...revenue.entries()]
          .map(([currency, minor]) => formatMoney(minor, currency))
          .join(" + ")} (${payments.length} payment${payments.length === 1 ? "" : "s"})`;

  const studyMinutes = Math.round((studyTime._sum.durationSeconds ?? 0) / 60);
  return [
    "<b>Last 30 days</b>",
    `New signups: ${newUsers}`,
    `Lessons completed: ${lessonsCompleted}`,
    `Quiz attempts: ${quizAttempts}`,
    `Journal trades logged: ${trades}`,
    `Study time: ${studyMinutes} min`,
    revenueLine,
    "",
    `Active subscriptions: ${subscriptions}`,
    `Generated ${formatUtc(new Date())}`,
  ].join("\n");
}

async function messagesText(): Promise<string> {
  const [rows, total] = await Promise.all([
    db.contactMessage.findMany({
      where: { status: "NEW" },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { name: true, subject: true, createdAt: true },
    }),
    db.contactMessage.count({ where: { status: "NEW" } }),
  ]);

  if (total === 0) {
    return [
      "<b>Contact messages</b>",
      "No unanswered messages.",
      "",
      adminUrl("/admin/messages"),
    ].join("\n");
  }

  return [
    `<b>Contact messages</b> — ${total} unanswered`,
    "",
    ...rows.map(
      (row) =>
        `• ${escapeTelegramHtml(row.subject)} — ${escapeTelegramHtml(row.name)} (${relativeTime(row.createdAt)})`,
    ),
    "",
    total > rows.length ? `Showing the newest ${rows.length}.` : "",
    `Reply from ${adminUrl("/admin/messages")}`,
  ]
    .filter((line, index, all) => !(line === "" && all[index - 1] === ""))
    .join("\n");
}

async function activityText(): Promise<string> {
  const rows = await db.securityEvent.findMany({
    orderBy: { createdAt: "desc" },
    take: 6,
    select: { kind: true, severity: true, createdAt: true },
  });
  if (rows.length === 0) {
    return [
      "<b>Security activity</b>",
      "No security events recorded.",
      "",
      adminUrl("/admin/security"),
    ].join("\n");
  }
  return [
    "<b>Latest security events</b>",
    "",
    ...rows.map(
      (row) =>
        `• ${row.severity} · ${escapeTelegramHtml(row.kind)} (${relativeTime(row.createdAt)})`,
    ),
    "",
    adminUrl("/admin/security"),
  ].join("\n");
}

/** Runs one command and returns the HTML reply. Database errors are reported
 * honestly with the failure kept out of the message. */
export async function runTelegramCommand(command: TelegramCommand): Promise<string> {
  try {
    switch (command) {
      case "help":
        return helpText();
      case "status":
        return await statusText();
      case "stats":
        return await statsText();
      case "messages":
        return await messagesText();
      case "activity":
        return await activityText();
      default:
        return ["Unknown command. Send /help for the command list.", "", adminUrl("/admin")].join(
          "\n",
        );
    }
  } catch (error) {
    log.error("telegram command failed", {
      command,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    });
    return "That command could not be completed right now. The failure was logged; no data was changed.";
  }
}
