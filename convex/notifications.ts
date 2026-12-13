import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { upsertAutomationEvent } from "./lib/automation";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, signRequest } from "./lib/hmac";
import { LOAN_EVENTS } from "./lib/loanRules";
import { notificationKey } from "./lib/notify";
import { vLoanStatus } from "./model";

export const MAX_ATTEMPTS = 5;
const BASE_RETRY_DELAY_MS = 15_000;
const REQUEST_TIMEOUT_MS = 10_000;

// 15s, 30s, 60s, 120s between the five attempts.
export function retryDelayMs(attempt: number): number {
  return BASE_RETRY_DELAY_MS * 2 ** (attempt - 1);
}

// Other 4xx answers mean the request itself is wrong (a bad signature, a bad
// payload): sending it again gives the same answer. 404 is retried because n8n
// answers 404 while the webhook's workflow is inactive.
function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 404 || status === 408 || status === 429;
}

const vRecipient = v.union(v.literal("borrower"), v.literal("lender"));

const deliveryArgs = {
  loanId: v.id("loans"),
  status: vLoanStatus,
  recipient: vRecipient,
  attempt: v.number(),
};

// Exactly what n8n receives. Nothing else about the loan or either user.
const vPayload = v.object({
  event: v.union(...Object.values(LOAN_EVENTS).map((event) => v.literal(event))),
  loanId: v.id("loans"),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  recipient: v.object({ name: v.string(), email: v.string() }),
  idempotencyKey: v.string(),
});
type Payload = Infer<typeof vPayload>;

const vOutcome = v.union(
  v.object({ ok: v.literal(true) }),
  v.object({ ok: v.literal(false), detail: v.string(), retryable: v.boolean() }),
);
type Outcome = Infer<typeof vOutcome>;

// Null when this event was already delivered, so a duplicate run sends nothing.
export const payloadFor = internalQuery({
  args: { loanId: v.id("loans"), status: vLoanStatus, recipient: vRecipient },
  returns: v.union(vPayload, v.null()),
  handler: async (ctx, { loanId, status, recipient }) => {
    const idempotencyKey = notificationKey(loanId, status);
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing?.status === "sent") return null;
    const loan = await ctx.db.get(loanId);
    if (loan === null) return null;
    const person = await ctx.db.get(recipient === "borrower" ? loan.borrowerId : loan.lenderId);
    if (person === null) return null;
    return {
      event: LOAN_EVENTS[status],
      loanId,
      toolName: loan.toolName,
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipient: { name: person.name, email: person.email },
      idempotencyKey,
    };
  },
});

async function postToN8n(payload: Payload): Promise<Outcome> {
  const rawBody = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = await signRequest(env.CONVEX_TO_N8N_SECRET, timestamp, rawBody);
  try {
    const response = await fetch(env.N8N_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [TIMESTAMP_HEADER]: timestamp,
        [SIGNATURE_HEADER]: signature,
      },
      body: rawBody,
      // A redirect would carry the signed payload to a URL nobody configured.
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) return { ok: true };
    return { ok: false, detail: `http_${response.status}`, retryable: isRetryableStatus(response.status) };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, detail: timedOut ? "timeout" : "network_error", retryable: true };
  }
}

export const deliver = internalAction({
  args: deliveryArgs,
  returns: v.null(),
  handler: async (ctx, { loanId, status, recipient, attempt }) => {
    const payload = await ctx.runQuery(internal.notifications.payloadFor, { loanId, status, recipient });
    if (payload === null) return null;
    const outcome = await postToN8n(payload);
    await ctx.runMutation(internal.notifications.recordAttempt, { loanId, status, recipient, attempt, outcome });
    return null;
  },
});

// Records the attempt and queues the next one in a single transaction, so a
// retry is scheduled if and only if the failure was recorded.
export const recordAttempt = internalMutation({
  args: { ...deliveryArgs, outcome: vOutcome },
  returns: v.null(),
  handler: async (ctx, { loanId, status, recipient, attempt, outcome }) => {
    await upsertAutomationEvent(ctx, {
      loanId,
      kind: "request_notification",
      idempotencyKey: notificationKey(loanId, status),
      status: outcome.ok ? "sent" : "failed",
      attempt,
      detail: outcome.ok ? undefined : outcome.detail,
    });
    if (outcome.ok) return null;
    if (outcome.retryable && attempt < MAX_ATTEMPTS) {
      await ctx.scheduler.runAfter(retryDelayMs(attempt), internal.notifications.deliver, {
        loanId,
        status,
        recipient,
        attempt: attempt + 1,
      });
    } else {
      console.error(`n8n notification for loan ${loanId} (${status}) failed for good after attempt ${attempt}: ${outcome.detail}`);
    }
    return null;
  },
});
