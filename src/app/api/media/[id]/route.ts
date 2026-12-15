import { getStorageDriver } from "@/lib/storage";
import { getPublicMediaAsset } from "@/modules/cms/service";

/**
 * GET /api/media/[id] — serves a registered CMS image through the private
 * storage adapter. The client only ever sees an opaque registry id; no user
 * input becomes a storage path, and scriptable formats are never served.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/media/[id]">,
): Promise<Response> {
  const { id } = await params;
  const asset = await getPublicMediaAsset(id);
  if (!asset) return new Response(null, { status: 404 });

  const bytes = await getStorageDriver().get(asset.storageKey).catch(() => null);
  if (!bytes) return new Response(null, { status: 404 });

  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
