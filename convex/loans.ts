import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { rangesOverlap, todayUtc } from "./lib/dates";
import { appError } from "./lib/errors";
import { loansOfTool, transitionLoan } from "./lib/lending";
import { assertRequestDates, partyOf, recipientOf } from "./lib/loanRules";
import { scheduleLoanNotification } from "./lib/notify";
import { toLoanRow, vLoanRow } from "./lib/rows";
import type { LoanStatus } from "./model";

const LIST_LIMIT = 100;

export const mine = query({
  args: {},
  returns: v.array(vLoanRow),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const today = todayUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => toLoanRow(ctx, loan, user._id, today)));
  },
});

export const incoming = query({
  args: {},
  returns: v.array(vLoanRow),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const today = todayUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => toLoanRow(ctx, loan, user._id, today)));
  },
});

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  returns: v.id("loans"),
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (tool === null) throw appError("NOT_FOUND", "That tool no longer exists.");
    if (tool.ownerId === user._id) throw appError("FORBIDDEN", "You can't borrow your own tool.");
    const range = { startDate, endDate };
    assertRequestDates(range, todayUtc());

    const [approved, pending] = await Promise.all([
      loansOfTool(ctx, toolId, "approved"),
      loansOfTool(ctx, toolId, "pending"),
    ]);
    if (approved.some((loan) => rangesOverlap(loan, range))) {
      throw appError("CONFLICT", "Those dates are already booked.");
    }
    if (pending.some((loan) => loan.borrowerId === user._id && rangesOverlap(loan, range))) {
      throw appError("CONFLICT", "You already asked to borrow this tool on those dates.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      toolName: tool.name,
      borrowerId: user._id,
      lenderId: tool.ownerId,
      startDate,
      endDate,
      status: "pending",
    });
    await scheduleLoanNotification(ctx, loanId, "pending", recipientOf("borrower"));
    return loanId;
  },
});

// The caller's party (borrower or lender) is derived from the loan, and the
// TRANSITIONS table decides whether that party may make the move.
async function actOnLoan(ctx: MutationCtx, loanId: Id<"loans">, to: LoanStatus) {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  if (loan === null) throw appError("NOT_FOUND", "That request no longer exists.");
  const party = partyOf(loan, user._id);
  if (party === null) throw appError("FORBIDDEN", "You can only act on your own loans.");
  await transitionLoan(ctx, loan, to, party);
  return null;
}

const loanArgs = { loanId: v.id("loans") };

export const approve = mutation({
  args: loanArgs,
  returns: v.null(),
  handler: (ctx, { loanId }) => actOnLoan(ctx, loanId, "approved"),
});

export const decline = mutation({
  args: loanArgs,
  returns: v.null(),
  handler: (ctx, { loanId }) => actOnLoan(ctx, loanId, "declined"),
});

export const cancel = mutation({
  args: loanArgs,
  returns: v.null(),
  handler: (ctx, { loanId }) => actOnLoan(ctx, loanId, "cancelled"),
});

export const markReturned = mutation({
  args: loanArgs,
  returns: v.null(),
  handler: (ctx, { loanId }) => actOnLoan(ctx, loanId, "returned"),
});
