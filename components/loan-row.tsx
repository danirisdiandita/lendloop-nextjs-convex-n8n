"use client";

import type { LoanRow as LoanRowData } from "@/hooks/use-loans";
import { useNow } from "@/hooks/use-now";
import { formatDayRange, loanTiming } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ActivityLine } from "./activity-line";
import { LoanActions } from "./loan-actions";
import { LOAN_STATUS_TONE, LoanStatusBadge, StatusBadge, StatusDot } from "./status-badge";
import { PersonName } from "./trusted-badge";

function Counterparty({ loan }: { loan: LoanRowData }) {
  const lender = <PersonName name={loan.lender.name} trusted={loan.lender.trustedLender} />;
  switch (loan.viewerRole) {
    case "borrower":
      return <>Lent by {lender}</>;
    case "lender":
      return <>Requested by {loan.borrower.name}</>;
    case "admin":
      return (
        <>
          {loan.borrower.name} borrowing from {lender}
        </>
      );
  }
}

export function LoanRow({ loan }: { loan: LoanRowData }) {
  const now = useNow();
  const timing = loanTiming(loan, now);

  return (
    <div className="flex min-h-14 items-center gap-3 px-6 py-2 transition-colors duration-150 hover:bg-accent/50">
      <StatusDot tone={loan.isOverdue ? "red" : LOAN_STATUS_TONE[loan.status]} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{loan.toolName}</span>
          <span className="flex min-w-0 items-center gap-1 truncate text-muted-foreground">
            <Counterparty loan={loan} />
          </span>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{formatDayRange(loan.startDate, loan.endDate)}</span>
          {timing && (
            <>
              <span aria-hidden>·</span>
              <span className={cn(loan.isOverdue && "font-medium text-destructive")}>{timing}</span>
            </>
          )}
          {loan.activity.length > 0 && <span aria-hidden>·</span>}
          <ActivityLine activity={loan.activity} />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {loan.isOverdue && <StatusBadge tone="red" label="Overdue" />}
        <LoanStatusBadge status={loan.status} />
      </div>
      <LoanActions loan={loan} />
    </div>
  );
}
