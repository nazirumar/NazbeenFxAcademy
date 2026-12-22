import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireApiUser } from "@/lib/api";
import { resolveLessonAccess } from "@/modules/courses/access";
import { getCourseResource } from "@/modules/courses/media-storage";
import { isManagedAttachmentUrl, isSafeExternalUrl, safeDownloadFilename } from "@/modules/courses/media-validation";

type Context = { params: Promise<{ lessonId: string; attachmentId: string }> };

/**
 * GET /api/lessons/[lessonId]/attachments/[attachmentId] — access-checked
 * resource download. Managed private bytes are streamed from the storage
 * adapter; external references are only redirected when they pass HTTPS URL
 * validation. Storage keys are never exposed to students.
 */
export async function GET(_request: Request, context: Context): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { lessonId, attachmentId } = await context.params;
  const attachment = await db.lessonAttachment.findUnique({
    where: { id: attachmentId },
    select: { id: true, url: true, title: true, lessonId: true },
  });
  if (!attachment || attachment.lessonId !== lessonId) {
    return NextResponse.json({ ok: false, error: { code: "NOT_FOUND", message: "Attachment not found." } }, { status: 404 });
  }

  const access = await resolveLessonAccess(user, lessonId);
  if (!access.allowed) {
    return NextResponse.json(
      { ok: false, error: { code: "FORBIDDEN", message: `Attachment not accessible (${access.reason}).` } },
      { status: 403 },
    );
  }

  if (isManagedAttachmentUrl(attachment.url)) {
    const resource = await getCourseResource(attachment.url);
    if (!resource) {
      return NextResponse.json({ ok: false, error: { code: "NOT_FOUND", message: "Resource bytes are unavailable." } }, { status: 404 });
    }
    const body = new Uint8Array(resource.bytes);
    return new NextResponse(body.buffer as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": resource.mimeType,
        "Content-Disposition": `attachment; filename="${safeDownloadFilename(attachment.title)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  }

  const safeExternal = isSafeExternalUrl(attachment.url);
  if (!safeExternal) {
    return NextResponse.json(
      { ok: false, error: { code: "FORBIDDEN", message: "Attachment URL is not allowed." } },
      { status: 403 },
    );
  }
  return NextResponse.redirect(safeExternal, 302);
}
