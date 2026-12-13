import { expect, test } from "vitest";
import { api } from "./_generated/api";
import { daysFromToday, drill, insertLoan, setupBackend, signUp } from "./test.setup";

test("a non-admin cannot call any admin function", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const toolId = await alice.as.mutation(api.tools.create, drill);

  await expect(alice.as.query(api.admin.allLoans, {})).rejects.toThrow(/Only admins/);
  await expect(alice.as.query(api.admin.listUsers, {})).rejects.toThrow(/Only admins/);
  await expect(alice.as.mutation(api.admin.removeTool, { toolId })).rejects.toThrow(/Only admins/);
  await expect(
    alice.as.mutation(api.admin.setTrustedLender, { userId: alice.id, trusted: true }),
  ).rejects.toThrow(/Only admins/);
  expect((await alice.as.query(api.users.me, {}))?.trustedLender).toBe(false);
});

test("signed-out callers cannot call admin functions", async () => {
  const t = setupBackend();
  await expect(t.query(api.admin.allLoans, {})).rejects.toThrow(/Sign in/);
});

test("an admin can remove anyone's tool, declining its pending requests", async () => {
  const t = setupBackend();
  const admin = await signUp(t, "Root", { admin: true });
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  const loanId = await insertLoan(t, { toolId, borrowerId: bob.id, status: "pending", startDate: daysFromToday(1), endDate: daysFromToday(2) });

  await admin.as.mutation(api.admin.removeTool, { toolId });
  expect(await t.run((ctx) => ctx.db.get(toolId))).toBeNull();
  expect((await t.run((ctx) => ctx.db.get(loanId)))?.status).toBe("declined");
});

test("an admin cannot remove a tool that is out on an approved loan", async () => {
  const t = setupBackend();
  const admin = await signUp(t, "Root", { admin: true });
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  await insertLoan(t, { toolId, borrowerId: bob.id, status: "approved", startDate: daysFromToday(0), endDate: daysFromToday(2) });
  await expect(admin.as.mutation(api.admin.removeTool, { toolId })).rejects.toThrow(/approved loan/);
});

test("an admin sees every loan, can filter by status, and is offered no moves", async () => {
  const t = setupBackend();
  const admin = await signUp(t, "Root", { admin: true });
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  const toolId = await alice.as.mutation(api.tools.create, drill);
  await insertLoan(t, { toolId, borrowerId: bob.id, status: "returned", startDate: daysFromToday(-5), endDate: daysFromToday(-3) });
  const pendingId = await insertLoan(t, { toolId, borrowerId: bob.id, status: "pending", startDate: daysFromToday(1), endDate: daysFromToday(2) });

  const all = await admin.as.query(api.admin.allLoans, {});
  expect(all).toHaveLength(2);
  const pending = await admin.as.query(api.admin.allLoans, { status: "pending" });
  expect(pending).toMatchObject([
    { _id: pendingId, viewerRole: "admin", nextStatuses: [], borrower: { name: "Bob" }, lender: { name: "Alice" } },
  ]);
});

test("an admin marks a lender as trusted, and tool rows show it", async () => {
  const t = setupBackend();
  const admin = await signUp(t, "Root", { admin: true });
  const alice = await signUp(t, "Alice");
  const bob = await signUp(t, "Bob");
  await alice.as.mutation(api.tools.create, drill);

  await admin.as.mutation(api.admin.setTrustedLender, { userId: alice.id, trusted: true });
  const [row] = await bob.as.query(api.tools.list, {});
  expect(row.owner).toEqual({ name: "Alice", trustedLender: true });

  const users = await admin.as.query(api.admin.listUsers, {});
  expect(users.find((user) => user._id === alice.id)).toMatchObject({ trustedLender: true, role: "user" });
  expect(JSON.stringify(users)).not.toContain("@example.com");
});
