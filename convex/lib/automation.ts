import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { AutomationKind, AutomationStatus } from "../model";

export type AutomationOutcome = {
  loanId: Id<"loans">;
  kind: AutomationKind;
  idempotencyKey: string;
  status: AutomationStatus;
  attempt?: number;
  detail?: string;
};

// Every key embeds its loan id and kind (`<loanId>:<status>`, `overdue:<loanId>:<day>`),
// so one key never spans two loans. A `sent` row is final; a repeat updates a `failed` one.
export async function upsertAutomationEvent(
  ctx: MutationCtx,
  outcome: AutomationOutcome,
): Promise<{ created: boolean; id: Id<"automationEvents"> }> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("idempotencyKey", outcome.idempotencyKey))
    .unique();
  if (existing === null) {
    const id = await ctx.db.insert("automationEvents", { ...outcome, updatedAt: Date.now() });
    return { created: true, id };
  }
  if (existing.status !== "sent") {
    await ctx.db.patch(existing._id, {
      status: outcome.status,
      attempt: outcome.attempt ?? existing.attempt,
      detail: outcome.detail,
      updatedAt: Date.now(),
    });
  }
  return { created: false, id: existing._id };
}
