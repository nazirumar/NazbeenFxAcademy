"use client";

import { useState, useTransition } from "react";
import { BellOff, BellRing } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { toggleSpaceFollowAction } from "@/modules/community/actions";

/** Space follow toggle (client) — idempotent, deduped server-side. */
export function SpaceFollowButton({ spaceId, following }: { spaceId: string; following: boolean }) {
  const [pending, startTransition] = useTransition();
  const [isFollowing, setIsFollowing] = useState(following);

  const toggle = () => {
    startTransition(async () => {
      const result = await toggleSpaceFollowAction(spaceId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setIsFollowing(result.data.following);
      toast.success(result.data.following ? "Following this space." : "Unfollowed.");
    });
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={isFollowing ? "default" : "outline"}
      disabled={pending}
      onClick={toggle}
      aria-pressed={isFollowing}
    >
      {isFollowing ? <BellRing className="size-4" aria-hidden /> : <BellOff className="size-4" aria-hidden />}
      {isFollowing ? "Following" : "Follow"}
    </Button>
  );
}
