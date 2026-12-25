import Link from "next/link";
import { LogOut } from "lucide-react";
import { signOutAction } from "@/modules/auth/actions";
import { PageHeader } from "@/components/shared/page-header";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { ChangeEmailForm } from "@/components/dashboard/change-email-form";
import { ChangePasswordForm } from "@/components/dashboard/change-password-form";
import { DeleteAccountForm } from "@/components/dashboard/delete-account-form";
import { PreferencesForm } from "@/components/dashboard/preferences-form";
import { PushNotifications } from "@/components/dashboard/push-notifications";
import { RevokeSessionsButton } from "@/components/dashboard/revoke-sessions-button";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { TwoFactorSettings } from "@/components/dashboard/two-factor-settings";
import { db } from "@/lib/db";
import { getPushConfiguration } from "@/lib/push";
import { getOrCreatePreferences } from "@/modules/users/service";
import { getTwoFactorSummary } from "@/modules/auth/two-factor";
import { ROLE_LABELS } from "@/modules/auth/roles";

export const metadata = { title: "Settings — Nazbeen Academy" };

export default async function SettingsPage() {
  const user = await requireAuthenticatedUser("/dashboard/settings");
  const pushConfig = getPushConfiguration();
  const [preferences, twoFactor, pushDevices] = await Promise.all([
    getOrCreatePreferences(user.id),
    getTwoFactorSummary(user.id),
    pushConfig.configured ? db.pushSubscription.count({ where: { userId: user.id } }) : Promise.resolve(0),
  ]);

  const prefValues = {
    theme: preferences.theme,
    timezone: preferences.timezone,
    preferredLanguage: preferences.preferredLanguage,
    dailyStudyGoalMinutes: preferences.dailyStudyGoalMinutes,
    notifyLearningReminders: preferences.notifyLearningReminders,
    notifyAnnouncements: preferences.notifyAnnouncements,
    notifyCourseUpdates: preferences.notifyCourseUpdates,
    notifyCommunity: preferences.notifyCommunity,
    notifyEducationalEmails: preferences.notifyEducationalEmails,
    notifyPromotionalEmails: preferences.notifyPromotionalEmails,
    notifyEmail: preferences.notifyEmail,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Account, appearance, learning, notifications, security and account management — every setting here persists to your account."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Settings" }]}
      />

      {/* Account */}
      <SettingsSection
        title="Account"
        description="Identity facts and the email-change workflow."
      >
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[10rem_1fr]">
          <dt className="text-sm text-muted-foreground">Name</dt>
          <dd className="text-sm text-foreground">{user.name ?? "—"}</dd>
          <dt className="text-sm text-muted-foreground">Email</dt>
          <dd className="text-sm text-foreground">
            {user.email}{" "}
            {user.emailVerified ? (
              <Badge variant="secondary" className="ml-1 bg-success/15 text-success ring-1 ring-success/30">
                verified
              </Badge>
            ) : (
              <Badge variant="secondary" className="ml-1 bg-warning/15 text-warning ring-1 ring-warning/30">
                unverified
              </Badge>
            )}
          </dd>
          <dt className="text-sm text-muted-foreground">Role</dt>
          <dd>
            <Badge variant="secondary">{ROLE_LABELS[user.role]}</Badge>
          </dd>
          <dt className="text-sm text-muted-foreground">Status</dt>
          <dd>
            <Badge variant="secondary" className="bg-success/15 text-success ring-1 ring-success/30">
              {user.status}
            </Badge>
          </dd>
          <dt className="text-sm text-muted-foreground">Profile details</dt>
          <dd>
            <Link href="/dashboard/profile" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
              Edit display name, bio, timezone →
            </Link>
          </dd>
        </dl>
        <div className="mt-5 border-t border-border pt-5">
          <h3 className="mb-3 text-sm font-medium text-foreground">Change email address</h3>
          {user.emailVerified ? (
            <ChangeEmailForm currentEmail={user.email ?? ""} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Verify your current email first (banner at the top of the dashboard) — email changes
              are a sensitive action and require a verified account.
            </p>
          )}
        </div>
      </SettingsSection>

      {/* Appearance */}
      <SettingsSection title="Appearance" description="Dark is the brand default; light and system modes are fully supported.">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="sm:max-w-lg sm:flex-1">
            <PreferencesForm section="appearance" values={prefValues} />
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            Quick switch: <ThemeToggle />
          </div>
        </div>
      </SettingsSection>

      {/* Learning */}
      <SettingsSection title="Learning" description="Preferred language, timezone and your daily learning target.">
        <PreferencesForm section="learning" values={prefValues} />
      </SettingsSection>

      {/* Notifications */}
      <SettingsSection title="Notifications" description="What the platform may notify you about. Preferences persist immediately.">
        <PreferencesForm section="notifications" values={prefValues} />
        <Separator className="my-5" />
        <PushNotifications
          configured={pushConfig.configured}
          publicKey={pushConfig.publicKey}
          deviceCount={pushDevices}
        />
      </SettingsSection>

      {/* Security */}
      <SettingsSection
        title="Security"
        description="Session overview, revocation and password update."
      >
        <div className="space-y-5">
          <div className="rounded-lg border border-border p-4">
            <h3 className="text-sm font-medium text-foreground">Current session</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Signed in as {user.email}. Sessions use signed JWT tokens with a 30-day cookie;
              “remember me” sessions last 30 days, otherwise they expire after 12 hours server-side.
              Password changes and resets invalidate every existing session immediately.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <RevokeSessionsButton />
              <form action={signOutAction}>
                <Button type="submit" variant="ghost" size="sm">
                  <LogOut className="size-3.5" aria-hidden="true" />
                  Sign out on this device
                </Button>
              </form>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Because sessions are signed tokens rather than server-side records, individual
              other-device sessions cannot be listed — “sign out everywhere” invalidates all of them.
            </p>
          </div>
          <div className="border-t border-border pt-5">
            <h3 className="mb-3 text-sm font-medium text-foreground">Two-factor authentication</h3>
            <TwoFactorSettings
              enabled={twoFactor.enabled}
              confirmedAt={twoFactor.confirmedAt?.toISOString() ?? null}
              recoveryCodesRemaining={twoFactor.recoveryCodesRemaining}
            />
          </div>
          <div className="border-t border-border pt-5">
            <h3 className="mb-3 text-sm font-medium text-foreground">Update password</h3>
            <ChangePasswordForm />
          </div>
        </div>
      </SettingsSection>

      {/* Account management */}
      <SettingsSection
        title="Delete account"
        description="Irreversible removal of your account and learning data."
      >
        <DeleteAccountForm emailVerified={Boolean(user.emailVerified)} />
      </SettingsSection>

      <Separator />
      <p className="text-xs text-muted-foreground">
        Security note: role and status are managed exclusively by administrators through
        permission-checked, audited admin actions — nothing in this interface can change them.
      </p>
    </div>
  );
}
