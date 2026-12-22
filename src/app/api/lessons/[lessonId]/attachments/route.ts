import { revalidatePath } from "next/cache";
import { jsonResult, requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { uploadLessonAttachment } from "@/modules/courses/service";
import { courseMediaConfigured } from "@/modules/courses/media-storage";
import { validateCourseResourceUpload } from "@/modules/courses/media-validation";

type Context = { params: Promise<{ lessonId: string }> };

/**
 * POST /api/lessons/[lessonId]/attachments — authorized private upload.
 *
 * Role and course-ownership checks happen INSIDE uploadLessonAttachment before
 * any bytes are persisted. Returns only the access-checked download path; the
 * private storage key is never disclosed to the browser.
 */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const limiter = await rateLimit(`course:attachment:upload:${user.id}`, API_RATE_LIMITS.journalUpload);
  if (!limiter.allowed) {
    return jsonResult({ ok: false as const, error: { code: "RATE_LIMITED" as const, message: "Too many uploads — try again shortly." } });
  }
  if (!courseMediaConfigured()) {
    return jsonResult(
      { ok: false as const, error: { code: "PROVIDER_ERROR" as const, message: "Private course storage is not configured on this deployment." } },
      503,
    );
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "A multipart form with a file is required." } });
  }
  const file = form.get("file");
  const title = String(form.get("title") ?? "").trim();
  if (!(file instanceof File)) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Choose a file to upload." } });
  }
  if (!title || title.length > 120) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Attachment title must be 1–120 characters." } });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validated = validateCourseResourceUpload(bytes, file.type || "application/octet-stream");
  if (!validated.ok) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: validated.error } });
  }

  const { lessonId } = await context.params;
  const created = await uploadLessonAttachment(user.id, user.role, lessonId, {
    title,
    bytes,
    mimeType: validated.mimeType,
  });
  if (!created.ok) return jsonResult(created);

  revalidatePath("/admin/courses");
  revalidatePath(`/admin/courses/${created.data.courseId}/curriculum`);
  revalidatePath("/instructor/courses");
  revalidatePath(`/instructor/courses/${created.data.courseId}/edit`);
  return jsonResult({ ok: true as const, data: { id: created.data.id, url: `/api/lessons/${lessonId}/attachments/${created.data.id}` } }, 201);
}
