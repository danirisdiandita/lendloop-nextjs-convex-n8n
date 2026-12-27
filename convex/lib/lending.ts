import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { LoanStatus } from "../model";
import { rangesOverlap, todayUtc } from "./dates";
import { appError } from "./errors";
import { assertTransition, availabilityOf, isLapsedRequest, recipientOf, type Actor } from "./loanRules";
import { scheduleLoanNotification } from "./notify";

// .collect() is bounded: a borrower holds at most one live pending request per tool, and
// approved loans can't overlap, start more than the request horizon ahead, or reach history.
export async function loansOfTool(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  status: "pending" | "approved",
): Promise<Doc<"loans">[]> {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
    .collect();
}

export async function toolAvailability(ctx: QueryCtx, toolId: Id<"tools">, today: string) {
  const [approved, pending] = await Promise.all([
    loansOfTool(ctx, toolId, "approved"),
    loansOfTool(ctx, toolId, "pending"),
  ]);
  return {
    availability: availabilityOf(approved, pending, today),
    bookedRanges: approved.map(({ startDate, endDate }) => ({ startDate, endDate })),
  };
}

export async function transitionLoan(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  to: LoanStatus,
  actor: Actor,
): Promise<void> {
  assertTransition(loan.status, to, actor);

  if (to === "approved") {
    if (isLapsedRequest(loan, todayUtc())) {
      throw appError("CONFLICT", "This request's start date has passed. Ask the borrower to pick new dates.");
    }
    const approved = await loansOfTool(ctx, loan.toolId, "approved");
    if (approved.some((other) => rangesOverlap(other, loan))) {
      throw appError("CONFLICT", "These dates overlap a loan you already approved.");
    }
  }

  const now = Date.now();
  await ctx.db.patch(loan._id, to === "returned" ? { status: to, returnedAt: now } : { status: to, decidedAt: now });
  await scheduleLoanNotification(ctx, loan._id, to, recipientOf(actor));

  if (to === "approved") {
    const pending = await loansOfTool(ctx, loan.toolId, "pending");
    for (const other of pending) {
      if (rangesOverlap(other, loan)) await transitionLoan(ctx, other, "declined", "system");
    }
  }
}

export async function withdrawTool(ctx: MutationCtx, tool: Doc<"tools">): Promise<void> {
  const approved = await loansOfTool(ctx, tool._id, "approved");
  if (approved.length > 0) {
    throw appError("CONFLICT", "This tool has an approved loan. Mark it returned before removing the listing.");
  }
  for (const loan of await loansOfTool(ctx, tool._id, "pending")) {
    await transitionLoan(ctx, loan, "declined", "system");
  }
  await ctx.db.delete(tool._id);
}
