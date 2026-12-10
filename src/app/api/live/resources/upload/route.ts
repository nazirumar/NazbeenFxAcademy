import { jsonResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { addResource, isConfiguredResourceMime, MAX_RESOURCE_BYTES } from "@/modules/live/materials";
import type { LiveResourceKind } from "@prisma/client";

const KINDS = new Set(["PDF", "SLIDES", "WORKSHEET", "IMAGE", "EXTERNAL_LINK", "OUTLINE", "ASSIGNMENT"]);

/** POST /api/live/resources/upload — instructor/admin multipart upload. */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const limiter = await rateLimit(`live:upload:${user.id}`, API_RATE_LIMITS.liveUpload);
  if (!limiter.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Too many uploads — try again shortly." } }, 429);
  }
  const form = await request.formData().catch(() => null);
  if (!form) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A multipart form is required." } });
  }
  const sessionId = String(form.get("sessionId") ?? "");
  const title = String(form.get("title") ?? "");
  const kind = String(form.get("kind") ?? "PDF").toUpperCase() as LiveResourceKind;
  const externalUrl = String(form.get("externalUrl") ?? "") || null;
  const file = form.get("file");
  if (!sessionId || !KINDS.has(kind)) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A session and a valid resource kind are required." } });
  }

  if (kind === "EXTERNAL_LINK") {
    const result = await addResource(user, { sessionId, title, kind, externalUrl });
    return result.ok
      ? jsonResult({ ok: true as const, data: { id: result.data.id } })
      : jsonResult({ ok: false as const, error: { code: result.code, message: result.message } }, result.code === "FORBIDDEN" ? 403 : 400);
  }

  if (!(file instanceof File)) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A file is required for this resource kind." } });
  }
  if (file.size > MAX_RESOURCE_BYTES) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Files are limited to 10 MB." } }, 413);
  }
  if (!isConfiguredResourceMime(file.type)) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Allowed types: PDF, PNG, JPEG, WebP, TXT." } }, 415);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await addResource(user, { sessionId, title, kind, mimeType: file.type, bytes });
  return result.ok
    ? jsonResult({ ok: true as const, data: { id: result.data.id } })
    : jsonResult({ ok: false as const, error: { code: result.code, message: result.message } }, result.code === "FORBIDDEN" ? 403 : 400);
}
