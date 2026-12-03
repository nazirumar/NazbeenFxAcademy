"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { deleteTradeAction, setTradeStatusAction } from "@/modules/journal/actions";

/** Lifecycle controls on the trade detail page (server-validated transitions). */
export function TradeStatusActions({ tradeId, status }: { tradeId: string; status: "OPEN" | "CLOSED" | "CANCELLED" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const transition = (next: "OPEN" | "CLOSED" | "CANCELLED") => {
    startTransition(async () => {
      const result = await setTradeStatusAction(tradeId, next);
      if (result.ok) {
        toast.success(`Trade marked ${next.toLowerCase()}.`);
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "OPEN" ? (
        <>
          <Button size="sm" disabled={pending} onClick={() => transition("CLOSED")}>Mark closed</Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => transition("CANCELLED")}>Cancel trade</Button>
        </>
      ) : null}
      {status === "CLOSED" ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => transition("OPEN")}>Reopen for correction</Button>
      ) : null}
      {status === "CANCELLED" ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => transition("OPEN")}>Restore to open</Button>
      ) : null}
      <ConfirmDialog
        trigger={<Button size="sm" variant="destructive" disabled={pending}>Delete</Button>}
        title="Delete this trade?"
        description="The trade, its mistakes log and its attachments are permanently removed. This cannot be undone."
        confirmLabel="Delete trade"
        destructive
        onConfirm={async () => {
          const result = await deleteTradeAction(tradeId);
          if (result.ok) {
            toast.success("Trade deleted.");
            router.push("/dashboard/journal/trades");
          } else {
            toast.error(result.error.message);
          }
          return { ok: result.ok };
        }}
      />
    </div>
  );
}
