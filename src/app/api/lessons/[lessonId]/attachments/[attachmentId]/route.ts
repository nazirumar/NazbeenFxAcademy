import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireApiUser } from "@/lib/api";
import { resolveLessonAccess } from "@/modules/courses/access";

type Context = { params: Promise<{ lessonId: string; attachmentId: string }> };

/**
 * GET /api/lessons/[lessonId]/attachments/[attachmentId] — access-checked
 * attachment download. The stored URL is never public; the route validates
 * the viewer's lesson access and then redirects to the reference URL.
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

  return NextResponse.redirect(attachment.url, 302);
}
