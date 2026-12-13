import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { OVERDUE_BATCH_SIZE } from "./integration";
import { signRequest } from "./lib/hmac";
import { daysFromToday, drill, insertLoan, setupBackend, signUp, TEST_SECRETS, type TestBackend } from "./test.setup";

const nowSeconds = () => Math.floor(Date.now() / 1000);

async function post(
  t: TestBackend,
  path: string,
  body: unknown,
  options: { secret?: string; timestamp?: number; headers?: Record<string, string> } = {},
) {
  const rawBody = typeof body === "string" ? body : JSON.stringify(body);
  const timestamp = String(options.timestamp ?? nowSeconds());
  const signature = await signRequest(options.secret ?? TEST_SECRETS.N8N_TO_CONVEX_SECRET, timestamp, rawBody);
  return await t.fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-LendLoop-Timestamp": timestamp,
      "X-LendLoop-Signature": signature,
      ...options.headers,
    },
    body: rawBody,
  });
}

async function overdueScene(t: TestBackend) {
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  const overdue = await insertLoan(t, { toolId, borrowerId: bob.id, status: "approved", startDate: daysFromToday(-10), endDate: daysFromToday(-3) });
  await insertLoan(t, { toolId, borrowerId: bob.id, status: "approved", startDate: daysFromToday(-1), endDate: daysFromToday(0) });
  await insertLoan(t, { toolId, borrowerId: bob.id, status: "returned", startDate: daysFromToday(-20), endDate: daysFromToday(-15) });
  await insertLoan(t, { toolId, borrowerId: bob.id, status: "pending", startDate: daysFromToday(-9), endDate: daysFromToday(-8) });
  return { overdue, bob, alice };
}

describe("signature checks (both endpoints)", () => {
  test.each(["/n8n/overdue-loans", "/n8n/automation-events"])("%s rejects a wrong secret with 401", async (path) => {
    const t = setupBackend();
    const response = await post(t, path, {}, { secret: "not-the-shared-secret" });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
  });

  test.each(["/n8n/overdue-loans", "/n8n/automation-events"])("%s rejects a timestamp older than 5 minutes", async (path) => {
    const t = setupBackend();
    expect((await post(t, path, {}, { timestamp: nowSeconds() - 301 })).status).toBe(401);
  });

  test("a request with no signature headers is rejected", async () => {
    const t = setupBackend();
    const response = await t.fetch("/n8n/overdue-loans", { method: "POST", body: "{}" });
    expect(response.status).toBe(401);
  });

  test("a body changed after signing is rejected", async () => {
    const t = setupBackend();
    const timestamp = String(nowSeconds());
    const signature = await signRequest(TEST_SECRETS.N8N_TO_CONVEX_SECRET, timestamp, "{}");
    const response = await t.fetch("/n8n/overdue-loans", {
      method: "POST",
      headers: { "X-LendLoop-Timestamp": timestamp, "X-LendLoop-Signature": signature },
      body: JSON.stringify({ asOf: daysFromToday(0) }),
    });
    expect(response.status).toBe(401);
  });
});

describe("POST /n8n/overdue-loans", () => {
  test("returns only approved loans past their end date, with minimal fields", async () => {
    const t = setupBackend();
    const { overdue } = await overdueScene(t);
    const asOf = daysFromToday(0);
    const response = await post(t, "/n8n/overdue-loans", { asOf });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      asOf,
      loans: [
        {
          loanId: overdue,
          toolName: drill.name,
          endDate: daysFromToday(-3),
          daysOverdue: 3,
          borrower: { name: "Bob", email: "bob@example.com" },
          idempotencyKey: `overdue:${overdue}:${asOf}`,
        },
      ],
    });
  });

  test("defaults asOf to today (UTC) when the body is empty", async () => {
    const t = setupBackend();
    await overdueScene(t);
    const body = await (await post(t, "/n8n/overdue-loans", "")).json();
    expect(body.asOf).toBe(daysFromToday(0));
    expect(body.loans).toHaveLength(1);
  });

  test("leaves out a loan already reminded for that day", async () => {
    const t = setupBackend();
    const { overdue } = await overdueScene(t);
    const asOf = daysFromToday(0);
    const key = `overdue:${overdue}:${asOf}`;
    await post(t, "/n8n/automation-events", { loanId: overdue, kind: "overdue_reminder", status: "sent", idempotencyKey: key });
    expect((await (await post(t, "/n8n/overdue-loans", { asOf })).json()).loans).toEqual([]);
    const tomorrow = await (await post(t, "/n8n/overdue-loans", { asOf: daysFromToday(1) })).json();
    expect(tomorrow.loans.map((loan: { loanId: string }) => loan.loanId)).toContain(overdue);
  });

  test("hands out the next batch once n8n has reminded the first one", async () => {
    const t = setupBackend();
    const { bob, alice } = await overdueScene(t);
    const toolId = await alice.as.mutation(api.tools.create, { ...drill, name: "Ladder" });
    for (let i = 0; i < OVERDUE_BATCH_SIZE; i++) {
      await insertLoan(t, { toolId, borrowerId: bob.id, status: "approved", startDate: daysFromToday(-9), endDate: daysFromToday(-2) });
    }
    const asOf = daysFromToday(0);
    const first = (await (await post(t, "/n8n/overdue-loans", { asOf })).json()).loans;
    expect(first).toHaveLength(OVERDUE_BATCH_SIZE);
    for (const loan of first) {
      await post(t, "/n8n/automation-events", { loanId: loan.loanId, kind: "overdue_reminder", status: "sent", idempotencyKey: loan.idempotencyKey });
    }
    const second = (await (await post(t, "/n8n/overdue-loans", { asOf })).json()).loans;
    expect(second).toHaveLength(1);
    expect(first.map((loan: { loanId: string }) => loan.loanId)).not.toContain(second[0].loanId);
  });

  test.each([
    ["malformed JSON", "{not json", "invalid_json"],
    ["an impossible date", { asOf: "2026-02-31" }, "invalid_body"],
    ["an unknown field", { asOf: daysFromToday(0), extra: true }, "invalid_body"],
    ["a date after tomorrow", { asOf: daysFromToday(2) }, "invalid_body"],
  ])("rejects %s with 400", async (_label, body, error) => {
    const t = setupBackend();
    const response = await post(t, "/n8n/overdue-loans", body);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(error);
  });
});

describe("POST /n8n/automation-events", () => {
  test("is idempotent: the same key twice creates one record", async () => {
    const t = setupBackend();
    const { overdue } = await overdueScene(t);
    const event = { loanId: overdue, kind: "overdue_reminder", status: "sent", idempotencyKey: `overdue:${overdue}:${daysFromToday(0)}` };

    const first = await post(t, "/n8n/automation-events", event);
    const second = await post(t, "/n8n/automation-events", event);
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody).toEqual({ created: true, id: expect.any(String) });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ created: false, id: firstBody.id });
    const rows = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(rows).toHaveLength(1);
  });

  test("a later success upgrades a failure on the same key, and the loan row shows it", async () => {
    const t = setupBackend();
    const { overdue, alice } = await overdueScene(t);
    const key = `overdue:${overdue}:${daysFromToday(0)}`;
    await post(t, "/n8n/automation-events", { loanId: overdue, kind: "overdue_reminder", status: "failed", idempotencyKey: key, detail: "smtp_timeout" });
    await post(t, "/n8n/automation-events", { loanId: overdue, kind: "overdue_reminder", status: "sent", idempotencyKey: key });
    await post(t, "/n8n/automation-events", { loanId: overdue, kind: "overdue_reminder", status: "failed", idempotencyKey: key });

    const rows = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(rows).toMatchObject([{ status: "sent", idempotencyKey: key }]);
    expect(rows[0].detail).toBeUndefined();
    const row = (await alice.as.query(api.loans.incoming, {})).find((loan) => loan._id === overdue);
    expect(row?.activity).toMatchObject([{ kind: "overdue_reminder", status: "sent" }]);
  });

  test("an unknown or malformed loan id is a 404", async () => {
    const t = setupBackend();
    const response = await post(t, "/n8n/automation-events", { loanId: "nope", kind: "overdue_reminder", status: "sent", idempotencyKey: "overdue:nope:2026-01-01" });
    expect(response.status).toBe(404);
  });

  test("n8n can only write the overdue key of the loan it names, never a notification row", async () => {
    const t = setupBackend();
    const { overdue, bob, alice } = await overdueScene(t);
    const toolId = await alice.as.mutation(api.tools.create, { ...drill, name: "Ladder" });
    const other = await insertLoan(t, { toolId, borrowerId: bob.id, status: "approved", startDate: daysFromToday(-5), endDate: daysFromToday(-2) });
    const today = daysFromToday(0);
    const attempts = [
      { loanId: other, kind: "overdue_reminder", idempotencyKey: `overdue:${overdue}:${today}` },
      { loanId: overdue, kind: "overdue_reminder", idempotencyKey: `${overdue}:approved` },
      { loanId: overdue, kind: "request_notification", idempotencyKey: `${overdue}:approved` },
      { loanId: overdue, kind: "overdue_reminder", idempotencyKey: `overdue:${overdue}:someday` },
    ];
    for (const attempt of attempts) {
      const response = await post(t, "/n8n/automation-events", { ...attempt, status: "sent" });
      expect(response.status).toBe(400);
    }
    const rows = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(rows).toEqual([]);
  });

  test.each([
    ["a missing field", { kind: "overdue_reminder", status: "sent", idempotencyKey: "overdue:x:2026-12-13" }],
    ["an unknown kind", { loanId: "x", kind: "sms", status: "sent", idempotencyKey: "overdue:x:2026-12-13" }],
    ["an unknown status", { loanId: "x", kind: "overdue_reminder", status: "maybe", idempotencyKey: "overdue:x:2026-12-13" }],
    ["an extra field", { loanId: "x", kind: "overdue_reminder", status: "sent", idempotencyKey: "overdue:x:2026-12-13", email: "bob@example.com" }],
  ])("rejects %s with 400", async (_label, body) => {
    const t = setupBackend();
    const response = await post(t, "/n8n/automation-events", body);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("invalid_body");
  });
});
