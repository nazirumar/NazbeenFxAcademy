import { jsonResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { buildStorageKey, contentHash, getStorageDriver, validateImageUpload } from "@/lib/storage";
import { hasPermission } from "@/modules/auth/roles";
import { isCmsEnabled, registerMediaAsset } from "@/modules/cms/service";

/** POST /api/admin/media — SUPER_ADMIN upload into the private media registry. */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  if (!hasPermission(user, "settings:manage")) {
    return jsonResult({ ok: false as const, error: { code: "FORBIDDEN" as const, message: "Media management requires SUPER_ADMIN." } }, 403);
  }
  if (!(await isCmsEnabled())) {
    return jsonResult({ ok: false as const, error: { code: "FORBIDDEN" as const, message: "CMS is not enabled on this deployment." } }, 403);
  }
  const limiter = await rateLimit(`cms:media:upload:${user.id}`, API_RATE_LIMITS.journalUpload);
  if (!limiter.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Too many uploads — try again shortly." } });
  }

  const driver = getStorageDriver();
  if (!driver.isConfigured()) {
    return jsonResult({ ok: false as const, error: { code: "PROVIDER_ERROR" as const, message: "Private storage is not configured on this deployment — uploads are unavailable." } }, 503);
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A multipart form with a file is required." } });
  }
  const file = form.get("file");
  const altText = String(form.get("altText") ?? "").trim();
  if (!(file instanceof File) || !altText) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "An image file and alt text are required." } });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validated = validateImageUpload(bytes, file.type || "application/octet-stream");
  if (!validated.ok) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: validated.error } });
  }

  const storageKey = buildStorageKey(validated.mimeType);
  await driver.put(storageKey, bytes, validated.mimeType);
  const registered = await registerMediaAsset(user, {
    storageKey,
    provider: driver.id === "neon-object-storage" ? "OBJECT_STORAGE" : "LOCAL",
    mimeType: validated.mimeType,
    byteSize: bytes.byteLength,
    sha256: contentHash(bytes),
    altText,
  });
  if (!registered.ok) {
    await driver.remove(storageKey).catch(() => undefined);
    return jsonResult({ ok: false as const, error: { code: registered.code, message: registered.message } });
  }
  return jsonResult({ ok: true as const, data: { id: registered.data.id } });
}
