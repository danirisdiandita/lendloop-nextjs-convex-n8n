import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { upsertAutomationEvent } from "./lib/automation";
import { daysBetween } from "./lib/dates";
import { vAutomationStatus } from "./model";

export const OVERDUE_BATCH_SIZE = 200;

export function overdueKey(loanId: string, asOf: string): string {
  return `overdue:${loanId}:${asOf}`;
}

const vOverdueLoan = v.object({
  loanId: v.id("loans"),
  toolName: v.string(),
  endDate: v.string(),
  daysOverdue: v.number(),
  borrower: v.object({ name: v.string(), email: v.string() }),
  idempotencyKey: v.string(),
});

// Reminded loans are skipped before the batch limit, so calling again after the
// write-backs returns the next batch instead of the same reminded loans.
export const overdueLoansToRemind = internalQuery({
  args: { asOf: v.string() },
  returns: v.array(vOverdueLoan),
  handler: async (ctx, { asOf }) => {
    const batch: (typeof vOverdueLoan.type)[] = [];
    const overdue = ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", asOf));
    for await (const loan of overdue) {
      const idempotencyKey = overdueKey(loan._id, asOf);
      const reminder = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .unique();
      if (reminder?.status === "sent") continue;
      const borrower = await ctx.db.get(loan.borrowerId);
      if (borrower === null) continue;
      batch.push({
        loanId: loan._id,
        toolName: loan.toolName,
        endDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, asOf),
        borrower: { name: borrower.name, email: borrower.email },
        idempotencyKey,
      });
      if (batch.length === OVERDUE_BATCH_SIZE) break;
    }
    return batch;
  },
});

export const recordReminder = internalMutation({
  args: {
    loanId: v.string(),
    kind: v.literal("overdue_reminder"),
    status: vAutomationStatus,
    idempotencyKey: v.string(),
    detail: v.optional(v.string()),
  },
  returns: v.union(
    v.object({ ok: v.literal(true), created: v.boolean(), id: v.id("automationEvents") }),
    v.object({ ok: v.literal(false), error: v.literal("unknown_loan") }),
  ),
  handler: async (ctx, { loanId: rawLoanId, ...event }) => {
    const loanId = ctx.db.normalizeId("loans", rawLoanId);
    if (loanId === null || (await ctx.db.get(loanId)) === null) {
      return { ok: false as const, error: "unknown_loan" as const };
    }
    const result = await upsertAutomationEvent(ctx, { loanId, ...event });
    return { ok: true as const, ...result };
  },
});
