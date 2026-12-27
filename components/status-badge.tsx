import { Badge } from "@/components/ui/badge";
import { AVAILABILITY_LABELS, LOAN_STATUS_LABELS, type Availability, type LoanStatus } from "@/convex/model";
import { cn } from "@/lib/utils";

export type StatusTone = "green" | "amber" | "blue" | "red" | "gray";

const DOT: Record<StatusTone, string> = {
  green: "bg-status-green",
  amber: "bg-status-amber",
  blue: "bg-status-blue",
  red: "bg-status-red",
  gray: "bg-status-gray",
};

export const AVAILABILITY_TONE: Record<Availability, StatusTone> = {
  available: "green",
  requested: "amber",
  on_loan: "blue",
};

export const LOAN_STATUS_TONE: Record<LoanStatus, StatusTone> = {
  pending: "amber",
  approved: "blue",
  declined: "gray",
  cancelled: "gray",
  returned: "gray",
};

export function StatusDot({ tone, className }: { tone: StatusTone; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-1.5 shrink-0 rounded-full", DOT[tone], className)} />;
}

export function StatusBadge({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <Badge variant="outline" className="h-5 gap-1.5 rounded-md px-1.5 font-medium text-muted-foreground">
      <StatusDot tone={tone} />
      {label}
    </Badge>
  );
}

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  return <StatusBadge tone={AVAILABILITY_TONE[availability]} label={AVAILABILITY_LABELS[availability]} />;
}

export function LoanStatusBadge({ status }: { status: LoanStatus }) {
  return <StatusBadge tone={LOAN_STATUS_TONE[status]} label={LOAN_STATUS_LABELS[status]} />;
}
