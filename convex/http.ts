import { httpRouter } from "convex/server";
import { z } from "zod";
import { internal } from "./_generated/api";
import { env, httpAction, type ActionCtx } from "./_generated/server";
import { addDays, isIsoDate, todayUtc } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyRequest } from "./lib/hmac";
import { AUTOMATION_KINDS, AUTOMATION_STATUSES } from "./model";

// Endpoints n8n calls. Each request must carry a fresh HMAC signature made with
// N8N_TO_CONVEX_SECRET; nothing is parsed or run before it is verified.
// Contract: docs/integration.md.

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
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return json(413, { error: "payload_too_large" });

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

const automationEventRequest = z.strictObject({
  loanId: z.string().min(1).max(64),
  kind: z.enum(AUTOMATION_KINDS),
  status: z.enum(AUTOMATION_STATUSES),
  idempotencyKey: z.string().min(1).max(200),
  detail: z.string().max(200).optional(),
});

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
    const loans = await ctx.runQuery(internal.integration.overdueLoans, { asOf });
    return json(200, { asOf, loans });
  }),
});

http.route({
  path: "/n8n/automation-events",
  method: "POST",
  handler: signedEndpoint("/n8n/automation-events", automationEventRequest, async (ctx, body) => {
    const result = await ctx.runMutation(internal.integration.recordAutomationEvent, body);
    if (!result.ok) {
      return result.error === "unknown_loan"
        ? json(404, { error: "unknown_loan" })
        : json(409, { error: "idempotency_key_reused", message: "This key belongs to another loan or kind." });
    }
    return json(result.created ? 201 : 200, { created: result.created, id: result.id });
  }),
});

export default http;
