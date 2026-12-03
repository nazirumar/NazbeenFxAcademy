import { requireApiUser } from "@/lib/api";
import { resolveReplayForViewer } from "@/modules/live/materials";

/**
 * GET /api/live/recordings/[id]/watch — access-checked replay handoff.
 * Recording URLs are stored server-side and never embedded in page source.
 */
export async function GET(_request: Request, props: RouteContext<"/api/live/recordings/[id]/watch">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const result = await resolveReplayForViewer(user, id);
  if (!result.ok) {
    const status = result.code === "NOT_FOUND" ? 404 : result.code === "CONFLICT" ? 409 : 403;
    return new Response(result.message, { status });
  }
  if (result.data.url) {
    return Response.redirect(result.data.url, 302);
  }
  return new Response("The replay is not hosted on this deployment yet (storage integration pending).", { status: 409 });
}
