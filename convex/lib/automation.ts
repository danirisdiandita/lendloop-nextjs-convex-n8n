import type { Doc, Id } from "../_generated/dataModel";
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

export type UpsertResult =
  | { ok: true; created: boolean; id: Id<"automationEvents"> }
  | { ok: false; error: "key_conflict" };

// One row per idempotency key, so a retry can never add a second reminder.
// A later "sent" upgrades a "failed" row; nothing downgrades a "sent" row.
export async function upsertAutomationEvent(
  ctx: MutationCtx,
  outcome: AutomationOutcome,
): Promise<UpsertResult> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("idempotencyKey", outcome.idempotencyKey))
    .unique();

  if (existing === null) {
    const id = await ctx.db.insert("automationEvents", { ...outcome, updatedAt: Date.now() });
    return { ok: true, created: true, id };
  }
  if (existing.loanId !== outcome.loanId || existing.kind !== outcome.kind) {
    return { ok: false, error: "key_conflict" };
  }
  const patch = mergeOutcome(existing, outcome);
  if (patch !== null) await ctx.db.patch(existing._id, { ...patch, updatedAt: Date.now() });
  return { ok: true, created: false, id: existing._id };
}

function mergeOutcome(existing: Doc<"automationEvents">, incoming: AutomationOutcome) {
  if (existing.status === "sent") return null;
  if (incoming.status === "failed" && (incoming.attempt ?? 0) <= (existing.attempt ?? 0)) return null;
  return { status: incoming.status, attempt: incoming.attempt ?? existing.attempt, detail: incoming.detail };
}
