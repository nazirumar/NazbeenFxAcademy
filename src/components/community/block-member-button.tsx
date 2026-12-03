"use client";

import { useState, useTransition } from "react";
import { UserX, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { blockUserAction, unblockUserAction } from "@/modules/community/actions";

/** Block / unblock control (client) — used on profiles and the block list. */
export function BlockMemberButton({ userId, blocked }: { userId: string; blocked: boolean }) {
  const [pending, startTransition] = useTransition();
  const [isBlocked, setIsBlocked] = useState(blocked);

  const toggle = () => {
    startTransition(async () => {
      const result = isBlocked ? await unblockUserAction(userId) : await blockUserAction(userId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setIsBlocked(result.data.blocked);
      toast.success(result.data.blocked ? "Member blocked — their content is hidden from you." : "Member unblocked.");
    });
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={isBlocked ? "secondary" : "outline"}
      disabled={pending}
      onClick={toggle}
    >
      {isBlocked ? <UserCheck className="size-4" aria-hidden /> : <UserX className="size-4" aria-hidden />}
      {isBlocked ? "Unblock" : "Block"}
    </Button>
  );
}
