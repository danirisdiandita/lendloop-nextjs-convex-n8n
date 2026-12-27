"use client";

import { useState } from "react";
import type { DateRange as PickedRange } from "react-day-picker";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { daysBetween } from "@/convex/lib/dates";
import { LIMITS } from "@/convex/model";
import { useRequestLoan } from "@/hooks/use-loans";
import { useNow } from "@/hooks/use-now";
import type { ToolRow } from "@/hooks/use-tools";
import { borrowWindow, isBookable, isoDay, localDate, rangeProblem } from "@/lib/borrow-range";
import { formatDayRange, pluralDays } from "@/lib/format";

export function BorrowDialog({
  tool,
  open,
  onOpenChange,
}: {
  tool: ToolRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const now = useNow();
  const [picked, setPicked] = useState<PickedRange | undefined>();
  const requestLoan = useRequestLoan();
  const { first, last } = borrowWindow(now);

  const range =
    picked?.from !== undefined
      ? { startDate: isoDay(picked.from), endDate: isoDay(picked.to ?? picked.from) }
      : undefined;
  const problem = range ? rangeProblem(range, tool.bookedRanges, now) : null;

  function close(next: boolean) {
    if (!next) setPicked(undefined);
    onOpenChange(next);
  }

  function submit() {
    if (!range || problem) return;
    requestLoan.mutate(
      { toolId: tool._id, ...range },
      {
        onSuccess: () => {
          toast.success("Request sent", { description: `${tool.owner.name} will be notified.` });
          close(false);
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-[360px]">
        <DialogHeader>
          <DialogTitle>Borrow {tool.name}</DialogTitle>
          <DialogDescription>
            Pick up to {LIMITS.loanDaysMax} days, starting within {LIMITS.requestHorizonDays} days. Booked days are
            greyed out.
          </DialogDescription>
        </DialogHeader>
        <Calendar
          mode="range"
          selected={picked}
          onSelect={setPicked}
          resetOnSelect
          excludeDisabled
          startMonth={localDate(first)}
          endMonth={localDate(last)}
          defaultMonth={localDate(first)}
          disabled={(date) => !isBookable(isoDay(date), tool.bookedRanges, now)}
          className="mx-auto rounded-md border"
        />
        <p aria-live="polite" className={problem ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {problem ??
            (range
              ? `${formatDayRange(range.startDate, range.endDate)} · ${pluralDays(daysBetween(range.startDate, range.endDate) + 1)}`
              : "Select a start date, then an end date.")}
        </p>
        <DialogFooter>
          <Button variant="ghost" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!range || problem !== null || requestLoan.isPending}>
            Request to borrow
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
