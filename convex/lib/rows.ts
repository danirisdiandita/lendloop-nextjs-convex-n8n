import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import {
  vAutomationKind,
  vAutomationStatus,
  vAvailability,
  vCategory,
  vCondition,
  vLoanStatus,
} from "../model";
import { toolAvailability } from "./lending";
import { daysOverdue, nextStatuses, partyOf } from "./loanRules";

// Read models returned to the UI. Each one carries exactly what a screen needs
// and nothing about other users beyond a display name.

const vDateRange = v.object({ startDate: v.string(), endDate: v.string() });

export const vToolRow = v.object({
  _id: v.id("tools"),
  _creationTime: v.number(),
  name: v.string(),
  category: vCategory,
  condition: vCondition,
  description: v.string(),
  owner: v.object({ name: v.string(), trustedLender: v.boolean() }),
  isMine: v.boolean(),
  availability: vAvailability,
  bookedRanges: v.array(vDateRange),
});
export type ToolRow = Infer<typeof vToolRow>;

export async function toToolRow(
  ctx: QueryCtx,
  tool: Doc<"tools">,
  viewerId: Id<"users">,
  today: string,
): Promise<ToolRow> {
  const [owner, { availability, bookedRanges }] = await Promise.all([
    ctx.db.get(tool.ownerId),
    toolAvailability(ctx, tool._id, today),
  ]);
  return {
    _id: tool._id,
    _creationTime: tool._creationTime,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
    owner: { name: owner?.name ?? "Unknown neighbor", trustedLender: owner?.trustedLender ?? false },
    isMine: tool.ownerId === viewerId,
    availability,
    bookedRanges,
  };
}

export const vPublicTool = v.object({ _id: v.id("tools"), name: v.string(), category: vCategory });

const ACTIVITY_LIMIT = 5;

export const vLoanRow = v.object({
  _id: v.id("loans"),
  _creationTime: v.number(),
  toolId: v.id("tools"),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  status: vLoanStatus,
  decidedAt: v.optional(v.number()),
  returnedAt: v.optional(v.number()),
  borrower: v.object({ _id: v.id("users"), name: v.string() }),
  lender: v.object({ _id: v.id("users"), name: v.string(), trustedLender: v.boolean() }),
  viewerRole: v.union(v.literal("borrower"), v.literal("lender"), v.literal("admin")),
  // The statuses the viewer may move this loan to, straight from TRANSITIONS,
  // so the UI shows exactly the buttons the backend will accept.
  nextStatuses: v.array(vLoanStatus),
  isOverdue: v.boolean(),
  daysOverdue: v.number(),
  activity: v.array(v.object({ kind: vAutomationKind, status: vAutomationStatus, at: v.number() })),
});
export type LoanRow = Infer<typeof vLoanRow>;

export async function toLoanRow(
  ctx: QueryCtx,
  loan: Doc<"loans">,
  viewerId: Id<"users">,
  today: string,
): Promise<LoanRow> {
  const [borrower, lender, events] = await Promise.all([
    ctx.db.get(loan.borrowerId),
    ctx.db.get(loan.lenderId),
    ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .take(ACTIVITY_LIMIT),
  ]);
  const party = partyOf(loan, viewerId);
  const overdueDays = daysOverdue(loan, today);
  return {
    _id: loan._id,
    _creationTime: loan._creationTime,
    toolId: loan.toolId,
    toolName: loan.toolName,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    decidedAt: loan.decidedAt,
    returnedAt: loan.returnedAt,
    borrower: { _id: loan.borrowerId, name: borrower?.name ?? "Unknown neighbor" },
    lender: {
      _id: loan.lenderId,
      name: lender?.name ?? "Unknown neighbor",
      trustedLender: lender?.trustedLender ?? false,
    },
    viewerRole: party ?? "admin",
    nextStatuses: party === null ? [] : nextStatuses(loan.status, party),
    isOverdue: overdueDays > 0,
    daysOverdue: overdueDays,
    activity: events.map((event) => ({ kind: event.kind, status: event.status, at: event.updatedAt })),
  };
}
