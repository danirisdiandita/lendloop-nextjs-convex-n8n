"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/convex/model";
import { useRemoveListing } from "@/hooks/use-admin";
import { useIsAdmin } from "@/hooks/use-current-user";
import type { ToolRow } from "@/hooks/use-tools";
import { formatDay } from "@/lib/format";
import { BorrowDialog } from "./borrow-dialog";
import { ConfirmDialog } from "./confirm-dialog";
import { AvailabilityBadge } from "./status-badge";
import { PersonName } from "./trusted-badge";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

export function ToolSheet({ tool, onClose }: { tool: ToolRow | undefined; onClose: () => void }) {
  return (
    <Sheet open={tool !== undefined} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-[480px]">{tool && <ToolDetail tool={tool} onClose={onClose} />}</SheetContent>
    </Sheet>
  );
}

function ToolDetail({ tool, onClose }: { tool: ToolRow; onClose: () => void }) {
  const isAdmin = useIsAdmin();
  const removeListing = useRemoveListing();
  const [borrowing, setBorrowing] = useState(false);
  const [removing, setRemoving] = useState(false);

  function remove() {
    removeListing.mutate(
      { toolId: tool._id },
      {
        onSuccess: () => {
          toast.success("Listing removed");
          onClose();
        },
      },
    );
  }

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="pr-6 text-base tracking-[-0.01em]">{tool.name}</SheetTitle>
        <SheetDescription asChild>
          <div>
            <AvailabilityBadge availability={tool.availability} />
          </div>
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
        <dl className="grid grid-cols-[96px_1fr] gap-x-4 gap-y-2">
          <Field label="Category">{CATEGORY_LABELS[tool.category]}</Field>
          <Field label="Condition">{CONDITION_LABELS[tool.condition]}</Field>
          <Field label="Owner">
            <PersonName name={tool.isMine ? "You" : tool.owner.name} trusted={tool.owner.trustedLender} />
          </Field>
        </dl>

        <section className="space-y-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">Description</h3>
          <p className="whitespace-pre-line">{tool.description || "No description."}</p>
        </section>

        <section className="space-y-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">Booked</h3>
          {tool.bookedRanges.length === 0 ? (
            <p className="text-muted-foreground">No approved loans coming up.</p>
          ) : (
            <ul className="space-y-1">
              {tool.bookedRanges.map((range) => (
                <li key={range.startDate}>
                  {formatDay(range.startDate)} to {formatDay(range.endDate)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <SheetFooter className="flex-row items-center border-t">
        {tool.isMine ? (
          <p className="flex-1 text-muted-foreground">
            This is your listing.{" "}
            <Link href="/listings" className="text-foreground underline-offset-4 hover:underline">
              Manage it in My listings
            </Link>
          </p>
        ) : (
          <Button onClick={() => setBorrowing(true)}>Request to borrow</Button>
        )}
        {isAdmin && !tool.isMine && (
          <Button
            variant="ghost"
            className="ml-auto text-destructive hover:text-destructive"
            disabled={removeListing.isPending}
            onClick={() => setRemoving(true)}
          >
            Remove listing
          </Button>
        )}
      </SheetFooter>

      {!tool.isMine && <BorrowDialog tool={tool} open={borrowing} onOpenChange={setBorrowing} />}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        copy={{
          title: `Remove ${tool.name}?`,
          description: `This deletes ${tool.owner.name}'s listing for everyone and declines its pending requests. A tool on loan can't be removed until it's returned.`,
          action: "Remove listing",
        }}
        onConfirm={remove}
      />
    </>
  );
}
