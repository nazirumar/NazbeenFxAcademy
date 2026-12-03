import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { isValidTimezone } from "@/modules/live/time";

/** Learning settings — explains what drives the student's data and where
 * preferences live (profile timezone drives streak day boundaries). */
export default async function LearningSettingsPage() {
  const user = await requireAuthenticatedUser("/dashboard/learning/settings");
  const [preference, profile] = await Promise.all([
    db.userPreference.findUnique({ where: { userId: user.id }, select: { timezone: true, notifyEmail: true } }),
    db.profile.findUnique({ where: { userId: user.id }, select: { displayName: true } }),
  ]);
  const timezone = preference?.timezone ?? "UTC";
  const valid = isValidTimezone(timezone);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning settings"
        description="How your learning data is measured. Learning-specific values derive from your account profile — there is nothing to configure here that isn't already managed in one place."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Settings" }]}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="p-4">
            <h2 className="text-sm font-semibold">Timezone for streaks and goals</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Streak day boundaries use <span className="font-mono text-foreground">{timezone}</span>{valid ? "" : " (invalid — falling back to UTC)"} from your profile preferences.
            </p>
            <a href="/dashboard/settings" className="mt-2 inline-block text-sm text-primary underline-offset-4 hover:underline">Edit in profile settings →</a>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="text-sm font-semibold">Email notifications</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Goal completions and achievement notifications are delivered in-app; email copies follow your account preference ({preference?.notifyEmail ? "enabled" : "disabled"}).
            </p>
            <a href="/dashboard/settings" className="mt-2 inline-block text-sm text-primary underline-offset-4 hover:underline">Edit notification preferences →</a>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="text-sm font-semibold">Privacy</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Your progress, skills, XP, achievements and goals are private to you. Only authorized academy staff can view summaries for mentoring — never other students.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="text-sm font-semibold">Display name</h2>
            <p className="mt-1 text-sm text-muted-foreground">Shown on your certificates and progress snapshots: {profile?.displayName ?? "not set"}.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
