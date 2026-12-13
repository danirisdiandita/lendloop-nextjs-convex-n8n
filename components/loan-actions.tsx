"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { LoanStatus } from "@/convex/model";
import { useApproveLoan, useCancelLoan, useDeclineLoan, useMarkReturned, type LoanRow } from "@/hooks/use-loans";
import { ConfirmDialog, type ConfirmCopy } from "./confirm-dialog";

type Move = Exclude<LoanStatus, "pending">;

type MoveSpec = {
  label: string;
  variant: "default" | "ghost" | "outline";
  success: string;
  confirm?: (loan: LoanRow) => ConfirmCopy;
};

// The backend's `nextStatuses` decides which of these appear; this table only says how each looks.
const MOVES: Record<Move, MoveSpec> = {
  approved: { label: "Approve", variant: "default", success: "Request approved" },
  declined: {
    label: "Decline",
    variant: "ghost",
    success: "Request declined",
    confirm: (loan) => ({
      title: "Decline this request?",
      description: `${loan.borrower.name} will be told you declined their request for ${loan.toolName}.`,
      action: "Decline",
    }),
  },
  cancelled: {
    label: "Cancel request",
    variant: "ghost",
    success: "Request cancelled",
    confirm: (loan) => ({
      title: "Cancel this request?",
      description: `${loan.lender.name} will be told you no longer need ${loan.toolName}.`,
      action: "Cancel request",
    }),
  },
  returned: { label: "Mark as returned", variant: "outline", success: "Marked as returned" },
};

const ORDER: Move[] = ["declined", "cancelled", "returned", "approved"];

function useLoanMoves() {
  const mutations = {
    approved: useApproveLoan(),
    declined: useDeclineLoan(),
    cancelled: useCancelLoan(),
    returned: useMarkReturned(),
  } satisfies Record<Move, unknown>;
  const busy = Object.values(mutations).some((mutation) => mutation.isPending);
  return { mutations, busy };
}

export function LoanActions({ loan }: { loan: LoanRow }) {
  const { mutations, busy } = useLoanMoves();
  const [confirming, setConfirming] = useState<Move | null>(null);
  const moves = ORDER.filter((move) => loan.nextStatuses.includes(move));
  if (moves.length === 0) return null;

  function run(move: Move) {
    mutations[move].mutate({ loanId: loan._id }, { onSuccess: () => toast.success(MOVES[move].success) });
  }

  const confirmSpec = confirming ? MOVES[confirming].confirm : undefined;

  return (
    <div className="flex shrink-0 items-center gap-1">
      {moves.map((move) => (
        <Button
          key={move}
          size="sm"
          variant={MOVES[move].variant}
          className="h-7"
          disabled={busy}
          onClick={() => (MOVES[move].confirm ? setConfirming(move) : run(move))}
        >
          {MOVES[move].label}
        </Button>
      ))}
      {confirming && confirmSpec && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirming(null)}
          copy={confirmSpec(loan)}
          onConfirm={() => run(confirming)}
        />
      )}
    </div>
  );
}
