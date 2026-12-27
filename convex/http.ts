import { httpRouter } from "convex/server";
import { z } from "zod";
import { internal } from "./_generated/api";
import { env, httpAction, type ActionCtx } from "./_generated/server";
import { addDays, isIsoDate, todayUtc } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyRequest } from "./lib/hmac";
import { AUTOMATION_STATUSES } from "./model";

// Nothing is parsed or run before the HMAC signature verifies. Contract: docs/integration.md.

const MAX_BODY_BYTES = 16 * 1024;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function signedEndpoint<T>(
  path: string,
  schema: z.ZodType<T>,
  handle: (ctx: ActionCtx, body: T) => Promise<Response>,
) {
  return httpAction(async (ctx, request) => {
    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) {
      return json(413, { error: "payload_too_large" });
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return json(413, { error: "payload_too_large" });
    }

    const verdict = await verifyRequest({
      secret: env.N8N_TO_CONVEX_SECRET,
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      signature: request.headers.get(SIGNATURE_HEADER),
      rawBody,
      nowSeconds: Math.floor(Date.now() / 1000),
    });
    if (!verdict.ok) {
      console.warn(`Rejected unsigned or stale request to ${path}: ${verdict.reason}`);
      return json(401, { error: "unauthorized" });
    }

    let parsedJson: unknown;
    try {
      parsedJson = rawBody.trim() === "" ? {} : JSON.parse(rawBody);
    } catch {
      return json(400, { error: "invalid_json" });
    }
    const parsed = schema.safeParse(parsedJson);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
      return json(400, { error: "invalid_body", issues });
    }
    return await handle(ctx, parsed.data);
  });
}

const isoDate = z.string().refine(isIsoDate, "must be a calendar day as YYYY-MM-DD");

const overdueRequest = z.strictObject({ asOf: isoDate.optional() });

// n8n writes back only overdue reminders, and only under the key /n8n/overdue-loans
// handed out, so it can't touch Convex's own notification rows or another loan's.
const automationEventRequest = z
  .strictObject({
    loanId: z.string().min(1).max(64),
    kind: z.literal("overdue_reminder"),
    status: z.enum(AUTOMATION_STATUSES),
    idempotencyKey: z.string().min(1).max(200),
    detail: z.string().max(200).optional(),
  })
  .refine(
    ({ loanId, idempotencyKey }) => {
      const prefix = `overdue:${loanId}:`;
      return idempotencyKey.startsWith(prefix) && isIsoDate(idempotencyKey.slice(prefix.length));
    },
    { path: ["idempotencyKey"], message: "must be overdue:<loanId>:<YYYY-MM-DD>" },
  );

const http = httpRouter();

http.route({
  path: "/n8n/overdue-loans",
  method: "POST",
  handler: signedEndpoint("/n8n/overdue-loans", overdueRequest, async (ctx, body) => {
    const today = todayUtc();
    const asOf = body.asOf ?? today;
    // A future asOf would turn current loans into "overdue" ones and hand out
    // their borrowers' emails early. One day of slack covers time zones.
    if (asOf > addDays(today, 1)) {
      return json(400, { error: "invalid_body", issues: [{ path: "asOf", message: "must not be after tomorrow (UTC)" }] });
    }
    const loans = await ctx.runQuery(internal.integration.overdueLoansToRemind, { asOf });
    return json(200, { asOf, loans });
  }),
});

http.route({
  path: "/n8n/automation-events",
  method: "POST",
  handler: signedEndpoint("/n8n/automation-events", automationEventRequest, async (ctx, body) => {
    const result = await ctx.runMutation(internal.integration.recordReminder, body);
    if (!result.ok) return json(404, { error: "unknown_loan" });
    return json(result.created ? 201 : 200, { created: result.created, id: result.id });
  }),
});

export default http;
