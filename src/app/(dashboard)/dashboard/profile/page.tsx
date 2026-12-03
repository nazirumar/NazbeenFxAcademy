import { UserRound } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { ProfileEditForm } from "@/components/dashboard/profile-edit-form";
import { CommunityProfileForm } from "@/components/community/community-profile-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getProfileByUserId } from "@/modules/users/queries";
import { getOrCreatePreferences } from "@/modules/users/service";
import { ROLE_LABELS } from "@/modules/auth/roles";

export const metadata = { title: "Profile — Nazbeen Academy" };

export default async function ProfilePage() {
  const user = await requireAuthenticatedUser("/dashboard/profile");
  const [profile, preferences] = await Promise.all([
    getProfileByUserId(user.id),
    getOrCreatePreferences(user.id),
  ]);
  const { db } = await import("@/lib/db");
  const communityProfile = await db.profile.findUnique({
    where: { userId: user.id },
    select: { username: true, interests: true, experienceLevel: true, communityVisible: true, activityVisible: true },
  });

  const memberSince = new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(user.createdAt ?? new Date());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        description="How you appear across the academy. Your role, email and account status can only be changed through their dedicated flows."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Profile" }]}
      />

      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center gap-4">
            {/* Avatar upload requires object storage (STORAGE_* env), which is
                not configured — initials fallback instead of a dead uploader. */}
            <span className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
              <UserRound className="size-5.5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">
                {profile?.displayName ?? user.name ?? "Unnamed member"}
              </p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </div>
            <Badge variant="secondary" className="ml-auto">
              {ROLE_LABELS[user.role]}
            </Badge>
          </div>
          <dl className="mt-5 grid gap-x-8 gap-y-2 border-t border-border pt-4 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">Account status</dt>
            <dd className="text-foreground">{user.status}</dd>
            <dt className="text-muted-foreground">Email verified</dt>
            <dd className="text-foreground">
              {user.emailVerified
                ? `Yes${user.emailVerified ? ` — ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(user.emailVerified)}` : ""}`
                : "No — use “Resend verification” in the banner above"}
            </dd>
            <dt className="text-muted-foreground">Member since</dt>
            <dd className="text-foreground">{memberSince}</dd>
            <dt className="text-muted-foreground">Default timezone</dt>
            <dd className="text-foreground">{preferences.timezone}</dd>
            <dt className="text-muted-foreground">Avatar</dt>
            <dd className="text-muted-foreground">
              Initials only for now — avatar uploads arrive with secure object storage.
            </dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Editable details</h2>
          <ProfileEditForm
            values={{
              displayName: profile?.displayName ?? user.name ?? "",
              bio: profile?.bio ?? "",
              timezone: profile?.timezone ?? preferences.timezone,
              country: profile?.country ?? "",
              preferredLanguage: profile?.preferredLanguage ?? preferences.preferredLanguage,
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="mb-1 text-sm font-semibold text-foreground">Community profile</h2>
          <p className="mb-4 text-xs text-muted-foreground">
            How you appear in the community — @username, interests, self-described level and privacy.
          </p>
          <CommunityProfileForm
            values={{
              username: communityProfile?.username ?? "",
              interests: communityProfile?.interests ?? "",
              experienceLevel: communityProfile?.experienceLevel ?? "NOT_SHARED",
              communityVisible: communityProfile?.communityVisible ?? true,
              activityVisible: communityProfile?.activityVisible ?? true,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
