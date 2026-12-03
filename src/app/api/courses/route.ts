import { jsonOk, jsonResult, parseJsonBody, requireApiUser } from "@/lib/api";
import { enrollInCourse } from "@/modules/courses/service";
import { enrollSchema } from "@/modules/courses/schemas";
import { getPublishedCourses } from "@/modules/courses/queries";

/** GET /api/courses — public catalog (published courses only). */
export async function GET(): Promise<Response> {
  const courses = await getPublishedCourses();
  return jsonOk(courses);
}

/** POST /api/courses/enroll — enroll the signed-in student by course slug. */
export async function POST(request: Request): Promise<Response> {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const parsed = await parseJsonBody(request);
  if (parsed.response) return parsed.response;

  const body = enrollSchema.safeParse(parsed.body);
  if (!body.success) {
    return jsonResult({ ok: false as const, error: { code: "VALIDATION" as const, message: "Body must be { slug }." } });
  }

  const result = await enrollInCourse(user.id, body.data.slug);
  return jsonResult(result, 201);
}
