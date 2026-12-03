import type { ReactNode } from "react";
import { requireMinimumRole } from "@/lib/authorization";

/**
 * Instructor workspace layout (Phase 11) — requires INSTRUCTOR rank or
 * above (MODERATOR/ADMIN/SUPER_ADMIN pass by hierarchy). Instructors manage
 * only sessions they are assigned to; the service layer enforces ownership
 * on every mutation.
 */
export default async function InstructorLayout({ children }: { children: ReactNode }) {
  await requireMinimumRole("INSTRUCTOR", "/instructor");
  return <div className="mx-auto w-full max-w-6xl px-4 py-8">{children}</div>;
}
