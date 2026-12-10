import { requireApiUser } from "@/lib/api";
import {
  getEarningsStatement,
  isEarningsPeriod,
  statementToCsv,
} from "@/modules/instructors/earnings";

// Statements are per-user reads resolved from the session; never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

function filenameFor(name: string, period: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `Nazbeen-Earnings-${period}${slug ? `-${slug}` : ""}.csv`;
}

/**
 * GET — CSV earnings statement for a UTC month. Identity always comes from the
 * session: instructors can only export their own statement, while
 * `compensation:manage` administrators may pass `?instructorId=`.
 */
export async function GET(
  request: Request,
  props: RouteContext<"/api/instructor/earnings/[period]">,
): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { period } = await props.params;
  if (!isEarningsPeriod(period)) {
    return errorResponse("Period must look like YYYY-MM.", 400);
  }

  const instructorId = new URL(request.url).searchParams.get("instructorId") ?? undefined;
  const result = await getEarningsStatement(user, { period, instructorId });
  if (!result.ok) {
    const status = result.code === "FORBIDDEN" ? 403 : result.code === "NOT_FOUND" ? 404 : 400;
    return errorResponse(result.message, status);
  }

  const csv = `\uFEFF${statementToCsv(result.data)}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filenameFor(
        result.data.instructor.displayName,
        period,
      )}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
