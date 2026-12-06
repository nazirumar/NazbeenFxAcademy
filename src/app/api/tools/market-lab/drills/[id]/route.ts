import { jsonServiceResult, requireApiUser } from "@/lib/api";
import { getDrill } from "@/modules/market-practice/service";

/** GET /api/tools/market-lab/drills/:id — a drill's revealed bars and predictions. */
export async function GET(_request: Request, props: RouteContext<"/api/tools/market-lab/drills/[id]">): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { id } = await props.params;
  const result = await getDrill(user.id, id);
  return jsonServiceResult(result);
}
