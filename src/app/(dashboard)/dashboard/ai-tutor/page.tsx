import { redirect } from "next/navigation";

import { requireAuthenticatedUser } from "@/lib/authorization";

/**
 * Phase 03 placeholder → Phase 09 module. The AI tutor now lives at
 * /dashboard/tutor; this URL redirects to preserve earlier links.
 */
export default async function AiTutorRedirectPage() {
  await requireAuthenticatedUser("/dashboard/ai-tutor");
  redirect("/dashboard/tutor");
}
