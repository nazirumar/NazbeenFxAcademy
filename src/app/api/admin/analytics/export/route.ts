import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/authorization";
import { buildAnalyticsCsv } from "@/modules/admin/analytics/export";

/** Server-authorized CSV export of real analytics datasets. */
export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const dataset = url.searchParams.get("dataset") ?? "";
  const result = await buildAnalyticsCsv(user, dataset, {
    range: url.searchParams.get("range") ?? undefined,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    sort: url.searchParams.get("sort") ?? undefined,
    planId: url.searchParams.get("planId") ?? undefined,
    courseId: url.searchParams.get("courseId") ?? undefined,
    enrollmentStatus: url.searchParams.get("enrollmentStatus") ?? undefined,
    registeredFrom: url.searchParams.get("registeredFrom") ?? undefined,
    registeredTo: url.searchParams.get("registeredTo") ?? undefined,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.code === "FORBIDDEN" ? 403 : 400 });
  }
  return new NextResponse(result.data.content, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.data.filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
