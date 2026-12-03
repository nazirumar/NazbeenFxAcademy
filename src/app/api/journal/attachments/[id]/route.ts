import { jsonResult, requireApiUser } from "@/lib/api";
import { db } from "@/lib/db";
import { getStorageDriver } from "@/lib/storage";

/** GET/DELETE a single attachment — ownership enforced on every call. */
export async function GET(_request: Request, props: RouteContext<"/api/journal/attachments/[id]">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const screenshot = await db.tradeScreenshot.findFirst({ where: { id, userId: user.id } });
  if (!screenshot) {
    return jsonResult({ ok: false as const, error: { code: "NOT_FOUND" as const, message: "Attachment not found." } }, 404);
  }
  const driver = getStorageDriver();
  if (!driver.isConfigured()) {
    return jsonResult({ ok: false as const, error: { code: "PROVIDER_ERROR" as const, message: "Attachment storage is not configured on this deployment." } }, 503);
  }
  const bytes = await driver.get(screenshot.storageKey);
  if (!bytes) {
    return jsonResult({ ok: false as const, error: { code: "NOT_FOUND" as const, message: "Attachment not found." } }, 404);
  }
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": screenshot.mimeType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="attachment"`,
    },
  });
}

export async function DELETE(_request: Request, props: RouteContext<"/api/journal/attachments/[id]">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const screenshot = await db.tradeScreenshot.findFirst({ where: { id, userId: user.id } });
  if (!screenshot) {
    return jsonResult({ ok: false as const, error: { code: "NOT_FOUND" as const, message: "Attachment not found." } }, 404);
  }
  await db.tradeScreenshot.delete({ where: { id } });
  await getStorageDriver().remove(screenshot.storageKey);
  return jsonResult({ ok: true as const, data: { id } });
}
