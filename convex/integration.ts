import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { upsertAutomationEvent } from "./lib/automation";
import { daysBetween } from "./lib/dates";
import { vAutomationKind, vAutomationStatus } from "./model";

// Internal functions behind the n8n HTTP endpoints in http.ts. The HTTP layer
// verifies the signature and parses the body before it calls anything here.

const OVERDUE_SCAN_LIMIT = 200;

export function overdueKey(loanId: string, asOf: string): string {
  return `overdue:${loanId}:${asOf}`;
}

// Approved loans whose end date is before `asOf`, minus those already reminded
// for `asOf`: a re-run on the same day sends no second reminder.
export const overdueLoans = internalQuery({
  args: { asOf: v.string() },
  returns: v.array(
    v.object({
      loanId: v.id("loans"),
      toolName: v.string(),
      endDate: v.string(),
      daysOverdue: v.number(),
      borrower: v.object({ name: v.string(), email: v.string() }),
      idempotencyKey: v.string(),
    }),
  ),
  handler: async (ctx, { asOf }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", asOf))
      .take(OVERDUE_SCAN_LIMIT);

    const rows = await Promise.all(
      loans.map(async (loan) => {
        const idempotencyKey = overdueKey(loan._id, asOf);
        const [reminder, borrower] = await Promise.all([
          ctx.db
            .query("automationEvents")
            .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
            .unique(),
          ctx.db.get(loan.borrowerId),
        ]);
        if (reminder?.status === "sent" || borrower === null) return null;
        return {
          loanId: loan._id,
          toolName: loan.toolName,
          endDate: loan.endDate,
          daysOverdue: daysBetween(loan.endDate, asOf),
          borrower: { name: borrower.name, email: borrower.email },
          idempotencyKey,
        };
      }),
    );
    return rows.filter((row) => row !== null);
  },
});

export const recordAutomationEvent = internalMutation({
  args: {
    loanId: v.string(),
    kind: vAutomationKind,
    status: vAutomationStatus,
    idempotencyKey: v.string(),
    detail: v.optional(v.string()),
  },
  returns: v.union(
    v.object({ ok: v.literal(true), created: v.boolean(), id: v.id("automationEvents") }),
    v.object({ ok: v.literal(false), error: v.union(v.literal("unknown_loan"), v.literal("key_conflict")) }),
  ),
  handler: async (ctx, { loanId: rawLoanId, ...event }) => {
    const loanId = ctx.db.normalizeId("loans", rawLoanId);
    if (loanId === null || (await ctx.db.get(loanId)) === null) return { ok: false as const, error: "unknown_loan" as const };
    return await upsertAutomationEvent(ctx, { loanId, ...event });
  },
});
