import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { daysFromToday, drill, setupBackend, signUp, TEST_SECRETS, type TestBackend } from "./test.setup";

type Delivery = { url: string; headers: Headers; body: string };

function fakeN8n(answers: Array<number | "network_error">) {
  const deliveries: Delivery[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      deliveries.push({ url: String(url), headers: new Headers(init?.headers), body: String(init?.body) });
      const answer = answers.length > 1 ? answers.shift()! : answers[0];
      if (answer === "network_error") throw new TypeError("fetch failed");
      return new Response(null, { status: answer });
    }),
  );
  return deliveries;
}

// Checked with crypto.subtle.verify, independent of the code that signed it.
async function signatureVerifies(secret: string, delivery: Delivery) {
  const timestamp = delivery.headers.get("X-LendLoop-Timestamp") ?? "";
  const hex = delivery.headers.get("X-LendLoop-Signature") ?? "";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = new Uint8Array(hex.match(/../g)?.map((byte) => parseInt(byte, 16)) ?? []);
  return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(`${timestamp}.${delivery.body}`));
}

async function eventsFor(t: TestBackend, loanId: Id<"loans">) {
  return await t.run(async (ctx) =>
    (await ctx.db.query("automationEvents").withIndex("by_loan", (q) => q.eq("loanId", loanId)).collect()).map(
      ({ kind, status, attempt, detail, idempotencyKey }) => ({ kind, status, attempt, detail, idempotencyKey }),
    ),
  );
}

async function scene(t: TestBackend) {
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const carol = await signUp(t, "Carol");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  return { alice, bob, carol, toolId };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a new request sends the lender a signed payload with only the fields n8n needs", async () => {
  const t = setupBackend();
  const deliveries = fakeN8n([200]);
  const { bob, toolId } = await scene(t);
  const dates = { startDate: daysFromToday(1), endDate: daysFromToday(3) };
  const loanId = await bob.as.mutation(api.loans.request, { toolId, ...dates });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(deliveries).toHaveLength(1);
  const [delivery] = deliveries;
  expect(delivery.url).toBe(TEST_SECRETS.N8N_WEBHOOK_URL);
  expect(delivery.headers.get("Content-Type")).toBe("application/json");
  expect(JSON.parse(delivery.body)).toEqual({
    event: "loan.requested",
    loanId,
    toolName: drill.name,
    ...dates,
    recipient: { name: "Alice", email: "alice@example.com" },
    idempotencyKey: `${loanId}:pending`,
  });
  expect(Number(delivery.headers.get("X-LendLoop-Timestamp"))).toBe(Math.floor(Date.now() / 1000));
  expect(await signatureVerifies(TEST_SECRETS.CONVEX_TO_N8N_SECRET, delivery)).toBe(true);
  expect(await signatureVerifies("some-other-secret", delivery)).toBe(false);
  expect(await eventsFor(t, loanId)).toEqual([
    { kind: "request_notification", status: "sent", attempt: 1, detail: undefined, idempotencyKey: `${loanId}:pending` },
  ]);
});

test("approving tells the borrower, and an auto-declined borrower hears too", async () => {
  const t = setupBackend();
  const deliveries = fakeN8n([200]);
  const { alice, bob, carol, toolId } = await scene(t);
  const chosen = await bob.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) });
  const overlapping = await carol.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(2), endDate: daysFromToday(3) });
  await alice.as.mutation(api.loans.approve, { loanId: chosen });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const sent = deliveries.map((d) => JSON.parse(d.body)).map((p) => [p.event, p.loanId, p.recipient.name]);
  expect(sent).toEqual(
    expect.arrayContaining([
      ["loan.requested", chosen, "Alice"],
      ["loan.requested", overlapping, "Alice"],
      ["loan.approved", chosen, "Bob"],
      ["loan.declined", overlapping, "Carol"],
    ]),
  );
  expect(sent).toHaveLength(4);
});

test.each([
  ["borrower", "Alice"],
  ["lender", "Bob"],
] as const)("when the %s marks a loan returned, the other party is told", async (who, recipient) => {
  const t = setupBackend();
  const deliveries = fakeN8n([200]);
  const { alice, bob, toolId } = await scene(t);
  const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(0), endDate: daysFromToday(1) });
  await alice.as.mutation(api.loans.approve, { loanId });
  await (who === "borrower" ? bob : alice).as.mutation(api.loans.markReturned, { loanId });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const returned = deliveries.map((d) => JSON.parse(d.body)).find((p) => p.event === "loan.returned");
  expect(returned.recipient.name).toBe(recipient);
});

test("a failing webhook is retried with backoff on the same event row until it succeeds", async () => {
  const t = setupBackend();
  const deliveries = fakeN8n([503, "network_error", 200]);
  const { bob, toolId } = await scene(t);
  const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) });
  const key = `${loanId}:pending`;

  vi.runOnlyPendingTimers();
  await t.finishInProgressScheduledFunctions();
  expect(await eventsFor(t, loanId)).toEqual([
    { kind: "request_notification", status: "failed", attempt: 1, detail: "http_503", idempotencyKey: key },
  ]);

  vi.advanceTimersByTime(14_999);
  await t.finishInProgressScheduledFunctions();
  expect(deliveries).toHaveLength(1);
  vi.advanceTimersByTime(1);
  await t.finishInProgressScheduledFunctions();
  expect(deliveries).toHaveLength(2);
  expect(await eventsFor(t, loanId)).toMatchObject([{ status: "failed", attempt: 2, detail: "network_error" }]);

  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(deliveries).toHaveLength(3);
  expect(await eventsFor(t, loanId)).toEqual([
    { kind: "request_notification", status: "sent", attempt: 3, detail: undefined, idempotencyKey: key },
  ]);
});

test("after five failed attempts it gives up, records the failure and keeps the loan", async () => {
  const t = setupBackend();
  const deliveries = fakeN8n(["network_error"]);
  const { bob, toolId } = await scene(t);
  const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(deliveries).toHaveLength(5);
  expect(await eventsFor(t, loanId)).toMatchObject([{ status: "failed", attempt: 5, detail: "network_error" }]);
  expect((await t.run((ctx) => ctx.db.get(loanId)))?.status).toBe("pending");
  const [row] = await bob.as.query(api.loans.mine, {});
  expect(row.activity).toMatchObject([{ kind: "request_notification", status: "failed" }]);
});

test("a rejected signature (401) is not retried", async () => {
  const t = setupBackend();
  const deliveries = fakeN8n([401]);
  const { bob, toolId } = await scene(t);
  const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(deliveries).toHaveLength(1);
  expect(await eventsFor(t, loanId)).toMatchObject([{ status: "failed", attempt: 1, detail: "http_401" }]);
});

test("an unset signing secret fails the delivery once, without sending or retrying", async () => {
  const t = setupBackend();
  process.env.CONVEX_TO_N8N_SECRET = "";
  const deliveries = fakeN8n([200]);
  const { bob, toolId } = await scene(t);
  const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(deliveries).toHaveLength(0);
  expect(await eventsFor(t, loanId)).toMatchObject([{ status: "failed", attempt: 1, detail: "signing_failed" }]);
});

test("an event that was already delivered is never sent again", async () => {
  const t = setupBackend();
  const deliveries = fakeN8n([200]);
  const { bob, toolId } = await scene(t);
  const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  await t.action(internal.notifications.deliver, { loanId, status: "pending", recipient: "lender", attempt: 1 });
  expect(deliveries).toHaveLength(1);
  expect(await eventsFor(t, loanId)).toHaveLength(1);
});
