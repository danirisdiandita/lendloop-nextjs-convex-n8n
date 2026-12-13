import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { todayUtc } from "./lib/dates";
import { appError } from "./lib/errors";
import { withdrawTool } from "./lib/lending";
import { toLoanRow, vLoanRow } from "./lib/rows";
import { vLoanStatus, vRole } from "./model";

const LIST_LIMIT = 200;

export const allLoans = query({
  args: { status: v.optional(vLoanStatus) },
  returns: v.array(vLoanRow),
  handler: async (ctx, { status }) => {
    const admin = await requireAdmin(ctx);
    const today = todayUtc();
    const loans =
      status === undefined
        ? await ctx.db.query("loans").order("desc").take(LIST_LIMIT)
        : await ctx.db
            .query("loans")
            .withIndex("by_status_endDate", (q) => q.eq("status", status))
            .order("desc")
            .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => toLoanRow(ctx, loan, admin._id, today)));
  },
});

// Names, not emails: an admin needs to recognize a lender, not contact them.
export const listUsers = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      name: v.string(),
      role: vRole,
      trustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").order("desc").take(LIST_LIMIT);
    return users.map(({ _id, _creationTime, name, role, trustedLender }) => ({
      _id,
      _creationTime,
      name,
      role,
      trustedLender,
    }));
  },
});

// Same rule as an owner deleting: refused while a loan is approved.
export const removeTool = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    await requireAdmin(ctx);
    const tool = await ctx.db.get(toolId);
    if (tool === null) throw appError("NOT_FOUND", "That tool no longer exists.");
    await withdrawTool(ctx, tool);
    return null;
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get(userId);
    if (user === null) throw appError("NOT_FOUND", "That user no longer exists.");
    await ctx.db.patch(userId, { trustedLender: trusted });
    return null;
  },
});
