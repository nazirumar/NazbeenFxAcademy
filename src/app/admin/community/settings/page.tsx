import { PageHeader } from "@/components/shared/page-header";
import { CommunitySettingsForm } from "@/components/community/community-settings-form";
import { ensureCommunitySettings } from "@/modules/community/spaces";

/** Admin: community settings (posting toggle + guidelines content). */
export default async function AdminCommunitySettingsPage() {
  const settings = await ensureCommunitySettings();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Community settings"
        description="Global community configuration. Changes are audited."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Community", href: "/admin/community" }, { label: "Settings" }]}
      />
      <div className="rounded-xl border border-border bg-surface p-5">
        <CommunitySettingsForm postingEnabled={settings.postingEnabled} guidelinesMd={settings.guidelinesMd ?? ""} />
      </div>
    </div>
  );
}
