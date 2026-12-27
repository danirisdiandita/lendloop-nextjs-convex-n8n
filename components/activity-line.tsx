"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AutomationKind, AutomationStatus } from "@/convex/model";
import type { LoanRow } from "@/hooks/use-loans";
import { useNow } from "@/hooks/use-now";
import { formatTimestamp, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const ACTIVITY_LABELS: Record<AutomationKind, Record<AutomationStatus, string>> = {
  request_notification: { sent: "Notification sent", failed: "Notification failed" },
  overdue_reminder: { sent: "Reminder sent", failed: "Reminder failed" },
};

// The bonus from the brief: what n8n last did for this loan, newest first from the backend.
export function ActivityLine({ activity }: { activity: LoanRow["activity"] }) {
  const now = useNow();
  const [latest] = activity;
  if (latest === undefined) return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "cursor-default text-xs text-muted-foreground",
            latest.status === "failed" && "text-destructive",
          )}
        >
          {ACTIVITY_LABELS[latest.kind][latest.status]} · {relativeTime(latest.at, now)}
        </span>
      </TooltipTrigger>
      <TooltipContent align="start">
        <ul className="space-y-0.5">
          {activity.map((event) => (
            <li key={`${event.kind}-${event.at}`}>
              {ACTIVITY_LABELS[event.kind][event.status]} · {formatTimestamp(event.at)}
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}
