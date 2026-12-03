import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/authorization";
import { readExportJob } from "@/modules/admin/platform";

/**
 * Secure export download — permission is re-checked server-side on every
 * request and the download itself is audited.
 */
export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await props.params;
  const result = await readExportJob(user, id);
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.code === "FORBIDDEN" ? 403 : 404 });
  const filename = `nazbeen-${result.data.kind}-${new Date().toISOString().slice(0, 10)}.${result.data.format === "CSV" ? "csv" : "json"}`;
  return new NextResponse(result.data.content, {
    headers: {
      "Content-Type": result.data.format === "CSV" ? "text/csv; charset=utf-8" : "application/json",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
