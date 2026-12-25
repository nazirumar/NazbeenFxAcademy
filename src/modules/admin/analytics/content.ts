import "server-only";
import { db } from "@/lib/db";
import { hasMinimumRole } from "@/modules/auth/roles";
import type { SessionUser } from "@/types/auth";
import type { AnalyticsRange } from "./filters";
import type { MetricsResult } from "./overview";

export interface ContentAnalytics {
  range: AnalyticsRange;
  inventory: {
    publishedCmsPages: number;
    totalCmsPages: number;
    mediaAssets: number;
    lessonAttachments: number;
    publishedLessons: number;
  };
  trackedMetrics: {
    label: string;
    status: "untracked";
    reason: string;
  }[];
  note: string;
}

export async function getContentAnalytics(
  actor: SessionUser,
  range: AnalyticsRange,
): Promise<MetricsResult<ContentAnalytics>> {
  if (!hasMinimumRole(actor, "ADMIN")) return { ok: false, code: "FORBIDDEN", message: "Admin access required." };

  const [totalCmsPages, publishedCmsPages, mediaAssets, lessonAttachments, publishedLessons] = await Promise.all([
    db.cmsPage.count(),
    db.cmsPage.count({ where: { status: "PUBLISHED" } }),
    db.mediaAsset.count(),
    db.lessonAttachment.count(),
    db.lesson.count({ where: { status: "PUBLISHED" } }),
  ]);

  return {
    ok: true,
    data: {
      range,
      inventory: { publishedCmsPages, totalCmsPages, mediaAssets, lessonAttachments, publishedLessons },
      trackedMetrics: [
        { label: "CMS page views", status: "untracked", reason: "No server-side page-view event model exists. Estimates are not shown." },
        { label: "Search queries", status: "untracked", reason: "No search query logging exists. Estimates are not shown." },
        { label: "Resource / attachment downloads", status: "untracked", reason: "Download events are not recorded. Asset counts are inventory, not usage." },
      ],
      note: "Only reliable recorded events are reported elsewhere in Analytics. Content inventory counts describe what exists, not how it performed.",
    },
  };
}
