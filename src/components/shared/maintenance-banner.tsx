import { getSettingValue } from "@/modules/admin/platform";

/**
 * Operator broadcast set from Admin → Settings (`platform.maintenance_notice`).
 * Rendered inside the dynamic shells (marketing, dashboard, admin) so the note
 * reflects the current database value on every request. A lookup failure hides
 * the banner instead of taking the shell down.
 */
export async function MaintenanceBanner() {
  let notice = "";
  try {
    notice = ((await getSettingValue("platform.maintenance_notice")) ?? "").trim();
  } catch {
    return null;
  }
  if (!notice) return null;
  return (
    <div
      role="status"
      className="border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-center text-sm leading-relaxed text-amber-900 dark:text-amber-200"
    >
      {notice}
    </div>
  );
}
