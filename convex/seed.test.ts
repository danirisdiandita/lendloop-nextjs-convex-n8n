import { expect, test } from "vitest";
import { internal } from "./_generated/api";
import { setupBackend } from "./test.setup";

test("seed is idempotent and includes exactly one overdue loan", async () => {
  const t = setupBackend();
  const first = await t.mutation(internal.seed.run, {});
  const second = await t.mutation(internal.seed.run, {});
  expect(first.created).toBe(true);
  expect(first.overdueLoanId).not.toBeNull();
  expect(second.created).toBe(false);

  const counts = await t.run(async (ctx) => ({
    users: (await ctx.db.query("users").collect()).length,
    tools: (await ctx.db.query("tools").collect()).length,
    loans: (await ctx.db.query("loans").collect()).length,
  }));
  expect(counts).toEqual({ users: 3, tools: 6, loans: 5 });

  const overdue = await t.query(internal.integration.overdueLoansToRemind, { asOf: new Date().toISOString().slice(0, 10) });
  expect(overdue.map((loan) => loan.loanId)).toEqual([first.overdueLoanId]);
});
