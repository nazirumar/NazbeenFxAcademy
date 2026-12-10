import { jsonResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { buildStorageKey, getStorageDriver, validateImageUpload } from "@/lib/storage";

const ALLOWED_KINDS = new Set(["ENTRY", "EXIT", "CHART", "NOTES"]);

/** POST /api/journal/attachments — multipart upload to an OWNED trade. */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`journal:upload:${user.id}`, API_RATE_LIMITS.journalUpload);
  if (!limiter.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Too many uploads — try again shortly." } });
  }

  const driver = getStorageDriver();
  if (!driver.isConfigured()) {
    return jsonResult({ ok: false as const, error: { code: "PROVIDER_ERROR" as const, message: "Attachment storage is not configured on this deployment — screenshots cannot be uploaded right now." } }, 503);
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A multipart form with a file is required." } });
  }
  const tradeId = String(form.get("tradeId") ?? "");
  const kind = String(form.get("kind") ?? "CHART").toUpperCase();
  const file = form.get("file");
  if (!tradeId || !ALLOWED_KINDS.has(kind) || !(file instanceof File)) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A trade, a valid kind and an image file are required." } });
  }

  // Ownership: uploading to someone else's trade is a 404, not a 403 (no oracle).
  const trade = await db.journalTrade.findFirst({ where: { id: tradeId, userId: user.id }, select: { id: true } });
  if (!trade) {
    return jsonResult({ ok: false as const, error: { code: "NOT_FOUND" as const, message: "Trade not found." } }, 404);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validated = validateImageUpload(bytes, file.type || "application/octet-stream");
  if (!validated.ok) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: validated.error } });
  }

  const storageKey = buildStorageKey(validated.mimeType);
  await driver.put(storageKey, bytes, validated.mimeType);
  const screenshot = await db.tradeScreenshot.create({
    data: {
      tradeId,
      userId: user.id,
      kind: kind as "ENTRY" | "EXIT" | "CHART" | "NOTES",
      storageKey,
      mimeType: validated.mimeType,
      sizeBytes: bytes.byteLength,
      originalName: file.name.slice(0, 120),
    },
    select: { id: true, kind: true, mimeType: true, sizeBytes: true, createdAt: true },
  });
  return jsonResult({ ok: true as const, data: { screenshot } });
}
