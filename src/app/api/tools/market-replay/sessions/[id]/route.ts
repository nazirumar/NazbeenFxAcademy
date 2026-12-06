import { jsonServiceResult, requireApiUser } from "@/lib/api";
import { getReplaySession } from "@/modules/market-practice/service";

/** GET /api/tools/market-replay/sessions/:id — revealed bars, balance and trades. */
export async function GET(_request: Request, props: RouteContext<"/api/tools/market-replay/sessions/[id]">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const result = await getReplaySession(user.id, id);
  return jsonServiceResult(result);
}
