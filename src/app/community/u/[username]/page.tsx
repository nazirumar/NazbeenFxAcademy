import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye, EyeOff, MessageSquare } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { BlockMemberButton } from "@/components/community/block-member-button";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getCommunityProfile } from "@/modules/community/profiles";
import { db } from "@/lib/db";

interface ProfilePageProps {
  params: Promise<{ username: string }>;
}

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "Self-described beginner",
  INTERMEDIATE: "Self-described intermediate",
  ADVANCED: "Self-described advanced",
};

/** Community profile view — privacy-controlled (never emails or roles). */
export default async function CommunityProfilePage({ params }: ProfilePageProps) {
  const viewer = await requireAuthenticatedUser("/community/u");
  const { username } = await params;

  const result = await getCommunityProfile(viewer, decodeURIComponent(username));
  if (!result.ok) notFound();
  const profile = result.data;

  // Block state for the block/unblock control (profile userId needed).
  const profileRow = await db.profile.findUnique({
    where: { username: decodeURIComponent(username).toLowerCase() },
    select: { userId: true },
  });
  const blockRow = !profile.isSelf && profileRow
    ? await db.communityBlock.findUnique({
        where: { blockerId_blockedId: { blockerId: viewer.id, blockedId: profileRow.userId } },
        select: { blockedId: true },
      })
    : null;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <PageHeader
        title={profile.displayName ?? `@${profile.username ?? "member"}`}
        description={profile.bio ?? undefined}
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Profile" }]}
      />
      <CommunityNav active="/community" />

      {profile.hidden ? (
        <div className="rounded-xl border border-border bg-surface p-6 text-center">
          <EyeOff className="mx-auto size-8 text-muted-foreground" aria-hidden />
          <p className="mt-2 text-sm text-muted-foreground">This member keeps their community profile private.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-start gap-4">
              <Avatar className="size-14">
                {profile.avatarUrl ? <AvatarImage src={profile.avatarUrl} alt="" /> : null}
                <AvatarFallback>{(profile.displayName ?? "M").slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {profile.username ? <span className="text-sm text-muted-foreground">@{profile.username}</span> : null}
                  {profile.experienceLevel && LEVEL_LABELS[profile.experienceLevel] ? (
                    <Badge variant="secondary">{LEVEL_LABELS[profile.experienceLevel]}</Badge>
                  ) : null}
                  {!profile.activityVisible ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <EyeOff className="size-3.5" aria-hidden /> Activity private
                    </span>
                  ) : null}
                </div>
                {profile.interests ? <p className="mt-2 text-sm text-muted-foreground">Interests: {profile.interests}</p> : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  <Eye className="mr-1 inline size-3.5" aria-hidden />
                  Joined {new Date(profile.joinedAt).toLocaleDateString()}
                </p>
              </div>
              {!profile.isSelf && profileRow ? (
                <BlockMemberButton userId={profileRow.userId} blocked={blockRow !== null} />
              ) : null}
            </div>
          </div>

          {profile.activityVisible || profile.isSelf ? (
            <>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl border border-border bg-surface p-3">
                  <p className="text-lg font-semibold tabular-nums">{profile.threadCount}</p>
                  <p className="text-xs text-muted-foreground">Discussions</p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-3">
                  <p className="text-lg font-semibold tabular-nums">{profile.postCount}</p>
                  <p className="text-xs text-muted-foreground">Replies</p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-3">
                  <p className="text-lg font-semibold tabular-nums">{profile.reactionCount}</p>
                  <p className="text-xs text-muted-foreground">Reactions received</p>
                </div>
              </div>

              {profile.threads.length > 0 ? (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold text-muted-foreground">Recent discussions</h2>
                  <ul className="space-y-2">
                    {profile.threads.map((thread) => (
                      <li key={thread.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                        <Link href={`/community/discussions/${thread.id}`} className="font-medium hover:text-primary hover:underline">
                          {thread.title}
                        </Link>
                        <span className="ml-2 text-xs text-muted-foreground">
                          {thread.spaceName} · {thread.replyCount} reply(s)
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {profile.posts.length > 0 ? (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold text-muted-foreground">Recent replies</h2>
                  <ul className="space-y-2">
                    {profile.posts.map((post) => (
                      <li key={post.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                        <Link href={`/community/discussions/${post.threadId}#post-${post.id}`} className="font-medium hover:text-primary hover:underline">
                          {post.threadTitle}
                        </Link>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{post.snippet}…</p>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ) : (
            <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
              This member keeps their community activity private.
            </p>
          )}

          {profile.isSelf ? (
            <p className="text-center text-xs text-muted-foreground">
              <MessageSquare className="mr-1 inline size-3.5" aria-hidden />
              Manage your username, interests and privacy in{" "}
              <Link href="/dashboard/profile" className="underline">your profile settings</Link>.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
