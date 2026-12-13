import { expect, test } from "vitest";
import { api } from "./_generated/api";
import { daysFromToday, drill, insertLoan, setupBackend, signUp } from "./test.setup";

test("an owner lists, edits and sees their tool", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const toolId = await alice.as.mutation(api.tools.create, { ...drill, name: "  Cordless drill  " });
  await alice.as.mutation(api.tools.update, { toolId, ...drill, condition: "fair" });

  const [row] = await alice.as.query(api.tools.mine, {});
  expect(row).toMatchObject({
    _id: toolId,
    name: "Cordless drill",
    condition: "fair",
    isMine: true,
    availability: "available",
    owner: { name: "Alice", trustedLender: false },
    bookedRanges: [],
  });
});

test("a non-owner can neither edit nor delete someone else's tool", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);

  await expect(bob.as.mutation(api.tools.update, { toolId, ...drill, name: "Mine now" })).rejects.toThrow(
    /your own listings/,
  );
  await expect(bob.as.mutation(api.tools.remove, { toolId })).rejects.toThrow(/your own listings/);
  expect(await t.run((ctx) => ctx.db.get(toolId))).toMatchObject({ name: drill.name });
});

test("signed-out callers cannot list or create tools", async () => {
  const t = setupBackend();
  await expect(t.query(api.tools.list, {})).rejects.toThrow(/Sign in/);
  await expect(t.mutation(api.tools.create, drill)).rejects.toThrow(/Sign in/);
});

test("tool names and descriptions are bounded", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  await expect(alice.as.mutation(api.tools.create, { ...drill, name: "   " })).rejects.toThrow(/Name/);
  await expect(
    alice.as.mutation(api.tools.create, { ...drill, description: "x".repeat(501) }),
  ).rejects.toThrow(/Description/);
});

test("listPublic returns only name and category of tools free right now", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const free = await alice.as.mutation(api.tools.create, drill);
  const bookedLater = await alice.as.mutation(api.tools.create, { ...drill, name: "Ladder", category: "other" });
  const requested = await alice.as.mutation(api.tools.create, { ...drill, name: "Tent", category: "camping" });
  const out = await alice.as.mutation(api.tools.create, { ...drill, name: "Mower", category: "garden" });
  await insertLoan(t, { toolId: bookedLater, borrowerId: bob.id, status: "approved", startDate: daysFromToday(3), endDate: daysFromToday(5) });
  await insertLoan(t, { toolId: requested, borrowerId: bob.id, status: "pending", startDate: daysFromToday(1), endDate: daysFromToday(2) });
  await insertLoan(t, { toolId: out, borrowerId: bob.id, status: "approved", startDate: daysFromToday(-1), endDate: daysFromToday(1) });

  const publicTools = await t.query(api.tools.listPublic, {});
  expect(publicTools).toEqual([
    { _id: bookedLater, name: "Ladder", category: "other" },
    { _id: free, name: drill.name, category: drill.category },
  ]);
});

test("list derives availability, filters by category and marks the viewer's own tools", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const drillId = await alice.as.mutation(api.tools.create, drill);
  const tentId = await bob.as.mutation(api.tools.create, { ...drill, name: "Tent", category: "camping" });
  await insertLoan(t, { toolId: drillId, borrowerId: bob.id, status: "pending", startDate: daysFromToday(1), endDate: daysFromToday(2) });
  await insertLoan(t, { toolId: tentId, borrowerId: alice.id, status: "approved", startDate: daysFromToday(-9), endDate: daysFromToday(-2) });

  const all = await bob.as.query(api.tools.list, {});
  expect(all.map((row) => [row.name, row.availability, row.isMine])).toEqual([
    ["Tent", "on_loan", true],
    ["Cordless drill", "requested", false],
  ]);
  const camping = await bob.as.query(api.tools.list, { category: "camping" });
  expect(camping.map((row) => row._id)).toEqual([tentId]);
});

test("deleting a tool is refused while a loan is approved", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  await insertLoan(t, { toolId, borrowerId: bob.id, status: "approved", startDate: daysFromToday(2), endDate: daysFromToday(4) });

  await expect(alice.as.mutation(api.tools.remove, { toolId })).rejects.toThrow(/approved loan/);
  expect(await t.run((ctx) => ctx.db.get(toolId))).not.toBeNull();
});

test("deleting a tool declines its pending requests", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  const loanId = await insertLoan(t, { toolId, borrowerId: bob.id, status: "pending", startDate: daysFromToday(1), endDate: daysFromToday(2) });

  await alice.as.mutation(api.tools.remove, { toolId });
  expect(await t.run((ctx) => ctx.db.get(toolId))).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(loanId))).toMatchObject({ status: "declined", toolName: drill.name });
});
