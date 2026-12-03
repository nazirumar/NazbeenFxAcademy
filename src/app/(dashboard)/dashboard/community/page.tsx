import { redirect } from "next/navigation";

import { requireAuthenticatedUser } from "@/lib/authorization";

/** Phase 03 placeholder → Phase 10 module. Community now lives at /community. */
export default async function CommunityRedirectPage() {
  await requireAuthenticatedUser("/dashboard/community");
  redirect("/community");
}
