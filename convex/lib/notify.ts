import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { LoanStatus } from "../model";
import type { Party } from "./loanRules";

// Queued in the same transaction as the loan change, so it is sent only if the
// change commits, and an n8n outage can never roll the change back.
export async function scheduleLoanNotification(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  status: LoanStatus,
  recipient: Party,
): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.notifications.deliver, { loanId, status, recipient, attempt: 1 });
}

export function notificationKey(loanId: Id<"loans">, status: LoanStatus): string {
  return `${loanId}:${status}`;
}
