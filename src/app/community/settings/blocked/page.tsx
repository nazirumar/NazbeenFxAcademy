import Link from "next/link";
import { UserX } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { BlockMemberButton } from "@/components/community/block-member-button";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listBlocks } from "@/modules/community/moderation";

/** Blocked members list — the viewer manages who they never see. */
export default async function BlockedMembersPage() {
  const user = await requireAuthenticatedUser("/community/settings/blocked");
  const blocks = await listBlocks(user);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <PageHeader
        title="Blocked members"
        description="You never see blocked members' discussions, replies, mentions or notifications — and they never see yours. Blocking is mutual for visibility and always blocks interaction."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Blocked members" }]}
      />
      <CommunityNav active="/community" />

      {blocks.length === 0 ? (
        <EmptyState
          icon={UserX}
          title="No blocked members"
          description="Use the Block button on a member's profile or next to their replies if you no longer want to interact with them."
        />
      ) : (
        <ul className="space-y-2">
          {blocks.map((block) => (
            <li key={block.id} className="flex items-center justify-between rounded-xl border border-border bg-surface p-4">
              <div>
                <p className="text-sm font-medium">
                  {block.blocked.profile?.displayName ?? block.blocked.name ?? "Member"}
                  {block.blocked.profile?.username ? (
                    <Link href={`/community/u/${block.blocked.profile.username}`} className="ml-2 text-xs text-muted-foreground hover:underline">
                      @{block.blocked.profile.username}
                    </Link>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">Blocked {new Date(block.createdAt).toLocaleDateString()}</p>
              </div>
              <BlockMemberButton userId={block.blockedId} blocked />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
