import { requireApiUser } from "@/lib/api";
import { API_RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { resolveResourceForViewer } from "@/modules/live/materials";

/**
 * GET /api/live/resources/[id]/download — the ONLY path resource bytes leave
 * the server. Access (session visibility + participation + visibility-from)
 * is re-validated per request; keys never appear in URLs.
 */
export async function GET(_request: Request, props: RouteContext<"/api/live/resources/[id]/download">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const limiter = await rateLimit(`live:download:${user.id}`, API_RATE_LIMITS.liveMutate);
  if (!limiter.allowed) {
    return new Response("Too many downloads — try again shortly.", { status: 429 });
  }
  const { id } = await props.params;
  const result = await resolveResourceForViewer(user, id);
  if (!result.ok) {
    const status = result.code === "NOT_FOUND" ? 404 : result.code === "CONFLICT" ? 409 : 403;
    return new Response(result.message, { status });
  }
  if (result.data.bytes) {
    const ext = result.data.mimeType === "application/pdf" ? ".pdf" : result.data.mimeType === "image/png" ? ".png" : result.data.mimeType === "image/webp" ? ".webp" : result.data.mimeType === "image/jpeg" ? ".jpg" : ".txt";
    const safeName = result.data.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "resource";
    return new Response(new Uint8Array(result.data.bytes), {
      headers: {
        "Content-Type": result.data.mimeType ?? "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeName}${ext}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  if (result.data.externalUrl) {
    return Response.redirect(result.data.externalUrl, 302);
  }
  return new Response("Resource not found.", { status: 404 });
}
