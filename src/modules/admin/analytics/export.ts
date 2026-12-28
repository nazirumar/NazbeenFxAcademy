import "server-only";
import { writeAudit } from "@/lib/audit";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import { parseAnalyticsRange } from "./filters";
import { getCoursePerformance } from "./courses";
import { getRevenueAnalytics } from "./revenue";
import { getStudentEngagement } from "./students";
import { getMembershipAnalytics } from "./memberships";
import type { MetricsResult } from "./overview";

export type AnalyticsDataset = "courses" | "revenue" | "students" | "memberships";

/** Neutralizes CSV formula injection for text cells without altering numeric columns. */
function csvEscape(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(headers: readonly string[], rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  return [headers.map(csvEscape).join(","), ...rows.map((row) => row.map(csvEscape).join(","))].join("\n");
}

/** Partially masks student email addresses in downloadable CSVs. */
function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  return `${local.slice(0, 2)}***@${domain.slice(0, 1)}***`;
}

export interface AnalyticsExportParams {
  range?: string;
  from?: string;
  to?: string;
  page?: string;
  sort?: string;
  planId?: string;
  courseId?: string;
  enrollmentStatus?: string;
  registeredFrom?: string;
  registeredTo?: string;
}

export async function buildAnalyticsCsv(
  actor: SessionUser,
  dataset: string,
  params: AnalyticsExportParams = {},
): Promise<MetricsResult<{ content: string; filename: string }>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };
  if (dataset !== "courses" && dataset !== "revenue" && dataset !== "students" && dataset !== "memberships") {
    return { ok: false, code: "VALIDATION", message: "Unknown analytics dataset." };
  }

  const { range } = parseAnalyticsRange({ range: params.range, from: params.from, to: params.to });
  const day = range.from.toISOString().slice(0, 10);
  const toDay = range.to.toISOString().slice(0, 10);
  let content: string;

  if (dataset === "courses") {
    const result = await getCoursePerformance(actor, range, { page: Number(params.page) || 1, pageSize: 100, sort: params.sort });
    if (!result.ok) return result;
    content = toCsv(
      ["course_id", "title", "slug", "status", "total_enrollments", "enrollments_in_range", "completions_in_range", "completed_enrollments", "active_enrollments", "published_lessons", "average_progress_percent", "completion_rate_percent", "lesson_completions_in_range", "quiz_attempts_in_range", "quiz_passed_in_range", "study_seconds_in_range"],
      result.data.rows.map((r) => [r.id, r.title, r.slug, r.status, r.totalEnrollments, r.enrollmentsInRange, r.completionsInRange, r.completedEnrollments, r.activeEnrollments, r.publishedLessons, r.averageProgressPercent, r.completionRatePercent, r.lessonCompletionsInRange, r.quizAttemptsInRange, r.quizPassedInRange, r.studySecondsInRange]),
    );
  } else if (dataset === "revenue") {
    const result = await getRevenueAnalytics(actor, range);
    if (!result.ok) return result;
    const d = result.data;
    content = toCsv(
      ["day_utc", "verified_gross_minor", "refunds_minor", "net_collected_minor"],
      d.dailyNet.map((point, index) => [point.bucket, d.dailyGross[index]?.value ?? 0, d.dailyRefunds[index]?.value ?? 0, point.value]),
    ) + "\n\n" + toCsv(
      ["plan", "kind", "currency", "verified_count", "verified_gross_minor", "discount_minor", "refunded_minor", "net_minor"],
      d.byPlan.map((r) => [r.label, r.kind, r.currency, r.verifiedCount, r.verifiedGrossMinor, r.discountMinor, r.refundedMinor, r.verifiedGrossMinor - r.refundedMinor]),
    );
  } else if (dataset === "memberships") {
    const result = await getMembershipAnalytics(actor, range);
    if (!result.ok) return result;
    const d = result.data;
    content = toCsv(
      ["plan", "kind", "currency", "active_subscribers", "new_subscriptions", "renewals", "cancellations", "expirations"],
      d.byPlan.map((r) => [r.label, r.kind, r.currency, r.activeSubscriptions, r.newSubscriptions, r.renewals, r.cancellations, r.expirations]),
    ) + "\n\n" + toCsv(
      ["status", "subscriptions_created_in_range"],
      d.statusBreakdown.map((r) => [r.status, r.count]),
    );
  } else {
    const result = await getStudentEngagement(actor, range, {
      page: Number(params.page) || 1,
      pageSize: 50,
      sort: params.sort,
      planId: params.planId,
      courseId: params.courseId,
      enrollmentStatus: params.enrollmentStatus,
      registeredFrom: params.registeredFrom,
      registeredTo: params.registeredTo,
    });
    if (!result.ok) return result;
    content = toCsv(
      ["user_id", "name", "email_masked", "account_status", "created_at_utc", "enrollments", "completed_enrollments", "lesson_completions_in_range", "study_seconds_in_range", "quiz_passed_in_range", "quiz_attempts_in_range", "quiz_average_score_percent", "last_activity_utc"],
      result.data.rows.map((r) => [r.id, r.name, maskEmail(r.email), r.status, r.createdAt.toISOString(), r.enrollments, r.completedEnrollments, r.lessonCompletionsInRange, r.studySecondsInRange, r.quizPassedInRange, r.quizAttemptsInRange, r.quizAverageScorePercent, r.lastActivityAt?.toISOString() ?? null]),
    );
  }

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "analytics.export_csv",
    targetType: "analytics",
    targetId: dataset,
    metadata: { range: range.key, from: day, to: toDay },
  });

  return { ok: true, data: { content, filename: `nazbeen-analytics-${dataset}-${day}-${toDay}.csv` } };
}
