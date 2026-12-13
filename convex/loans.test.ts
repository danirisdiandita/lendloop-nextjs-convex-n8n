import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { LoanStatus } from "./model";
import { daysFromToday, drill, insertLoan, setupBackend, signUp, type TestBackend } from "./test.setup";

async function lendingScene(t: TestBackend) {
  const lender = await signUp(t, "Alice");
  const borrower = await signUp(t, "Bob");
  const stranger = await signUp(t, "Carol");
  const toolId = await lender.as.mutation(api.tools.create, drill);
  return { lender, borrower, stranger, toolId };
}

async function statusOf(t: TestBackend, loanId: Id<"loans">) {
  return (await t.run((ctx) => ctx.db.get(loanId)))?.status;
}

describe("request", () => {
  test("creates a pending loan for the tool's owner", async () => {
    const t = setupBackend();
    const { lender, borrower, toolId } = await lendingScene(t);
    const loanId = await borrower.as.mutation(api.loans.request, {
      toolId,
      startDate: daysFromToday(1),
      endDate: daysFromToday(3),
    });
    expect(await t.run((ctx) => ctx.db.get(loanId))).toMatchObject({
      status: "pending",
      lenderId: lender.id,
      borrowerId: borrower.id,
      toolName: drill.name,
    });
  });

  test("rejects borrowing your own tool", async () => {
    const t = setupBackend();
    const { lender, toolId } = await lendingScene(t);
    await expect(
      lender.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) }),
    ).rejects.toThrow(/your own tool/);
  });

  test.each([
    ["a start date in the past", daysFromToday(-1), daysFromToday(2), /past/],
    ["an end date before the start", daysFromToday(5), daysFromToday(3), /on or after/],
    ["a malformed date", "2026-02-30", daysFromToday(3), /valid calendar days/],
    ["a loan longer than 30 days", daysFromToday(1), daysFromToday(31), /at most 30 days/],
  ])("rejects %s", async (_label, startDate, endDate, message) => {
    const t = setupBackend();
    const { borrower, toolId } = await lendingScene(t);
    await expect(borrower.as.mutation(api.loans.request, { toolId, startDate, endDate })).rejects.toThrow(message);
  });

  test("rejects dates that overlap an approved loan, inclusive of the end day", async () => {
    const t = setupBackend();
    const { borrower, stranger, toolId } = await lendingScene(t);
    await insertLoan(t, { toolId, borrowerId: stranger.id, status: "approved", startDate: daysFromToday(2), endDate: daysFromToday(4) });
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(4), endDate: daysFromToday(6) }),
    ).rejects.toThrow(/already booked/);
    await borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(5), endDate: daysFromToday(6) });
  });

  test("allows overlapping requests from different borrowers but one pending request per borrower per tool", async () => {
    const t = setupBackend();
    const { borrower, stranger, toolId } = await lendingScene(t);
    const dates = { toolId, startDate: daysFromToday(1), endDate: daysFromToday(3) };
    const first = await borrower.as.mutation(api.loans.request, dates);
    await stranger.as.mutation(api.loans.request, dates);
    const otherDates = { toolId, startDate: daysFromToday(10), endDate: daysFromToday(11) };
    await expect(borrower.as.mutation(api.loans.request, otherDates)).rejects.toThrow(/already have a pending request/);

    await borrower.as.mutation(api.loans.cancel, { loanId: first });
    await expect(borrower.as.mutation(api.loans.request, otherDates)).resolves.toBeDefined();
  });

  test("a lapsed pending request does not block a new one", async () => {
    const t = setupBackend();
    const { borrower, toolId } = await lendingScene(t);
    await insertLoan(t, { toolId, borrowerId: borrower.id, status: "pending", startDate: daysFromToday(-2), endDate: daysFromToday(1) });
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) }),
    ).resolves.toBeDefined();
  });

  test("a loan can start at most 90 days ahead", async () => {
    const t = setupBackend();
    const { borrower, toolId } = await lendingScene(t);
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(91), endDate: daysFromToday(92) }),
    ).rejects.toThrow(/at most 90 days from today/);
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(90), endDate: daysFromToday(91) }),
    ).resolves.toBeDefined();
  });
});

describe("transitions", () => {
  const moves = {
    approved: api.loans.approve,
    declined: api.loans.decline,
    cancelled: api.loans.cancel,
    returned: api.loans.markReturned,
  } as const;
  type Move = keyof typeof moves;
  type Who = "lender" | "borrower" | "stranger";

  const allowed: [LoanStatus, Move, Who][] = [
    ["pending", "approved", "lender"],
    ["pending", "declined", "lender"],
    ["pending", "cancelled", "borrower"],
    ["approved", "returned", "lender"],
    ["approved", "returned", "borrower"],
  ];
  const refused: [LoanStatus, Move, Who, RegExp][] = [
    ["pending", "approved", "borrower", /Only the lender/],
    ["pending", "declined", "borrower", /Only the lender/],
    ["pending", "cancelled", "lender", /Only the borrower/],
    ["pending", "returned", "lender", /already pending/],
    ["approved", "cancelled", "borrower", /already approved/],
    ["approved", "declined", "lender", /already approved/],
    ["declined", "approved", "lender", /already declined/],
    ["cancelled", "approved", "lender", /already cancelled/],
    ["returned", "returned", "borrower", /already returned/],
    ["pending", "approved", "stranger", /your own loans/],
    ["approved", "returned", "stranger", /your own loans/],
  ];

  test.each(allowed)("%s -> %s by the %s", async (from, to, who) => {
    const t = setupBackend();
    const scene = await lendingScene(t);
    const loanId = await insertLoan(t, { toolId: scene.toolId, borrowerId: scene.borrower.id, status: from, startDate: daysFromToday(1), endDate: daysFromToday(2) });
    await scene[who].as.mutation(moves[to], { loanId });
    expect(await statusOf(t, loanId)).toBe(to);
  });

  test.each(refused)("%s -> %s by the %s is refused", async (from, to, who, message) => {
    const t = setupBackend();
    const scene = await lendingScene(t);
    const loanId = await insertLoan(t, { toolId: scene.toolId, borrowerId: scene.borrower.id, status: from, startDate: daysFromToday(1), endDate: daysFromToday(2) });
    await expect(scene[who].as.mutation(moves[to], { loanId })).rejects.toThrow(message);
    expect(await statusOf(t, loanId)).toBe(from);
  });

  test("approving declines overlapping pending requests and keeps the others", async () => {
    const t = setupBackend();
    const { lender, borrower, stranger, toolId } = await lendingScene(t);
    const chosen = await borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(2), endDate: daysFromToday(4) });
    const overlapping = await stranger.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(4), endDate: daysFromToday(5) });
    const dana = await signUp(t, "Dana");
    const later = await dana.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(6), endDate: daysFromToday(7) });

    await lender.as.mutation(api.loans.approve, { loanId: chosen });
    expect(await statusOf(t, chosen)).toBe("approved");
    expect(await statusOf(t, overlapping)).toBe("declined");
    expect(await statusOf(t, later)).toBe("pending");
  });

  test("approving re-checks overlap with loans approved since the request", async () => {
    const t = setupBackend();
    const { lender, borrower, stranger, toolId } = await lendingScene(t);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(2), endDate: daysFromToday(4) });
    await insertLoan(t, { toolId, borrowerId: stranger.id, status: "approved", startDate: daysFromToday(3), endDate: daysFromToday(3) });
    await expect(lender.as.mutation(api.loans.approve, { loanId })).rejects.toThrow(/overlap/);
    expect(await statusOf(t, loanId)).toBe("pending");
  });

  test("a request whose start date has passed can be declined but not approved", async () => {
    const t = setupBackend();
    const { lender, borrower, toolId } = await lendingScene(t);
    const loanId = await insertLoan(t, { toolId, borrowerId: borrower.id, status: "pending", startDate: daysFromToday(-1), endDate: daysFromToday(2) });

    const [row] = await lender.as.query(api.loans.incoming, {});
    expect(row.nextStatuses).toEqual(["declined"]);
    await expect(lender.as.mutation(api.loans.approve, { loanId })).rejects.toThrow(/start date has passed/);
    const [tool] = await borrower.as.query(api.tools.list, {});
    expect(tool.availability).toBe("available");

    await lender.as.mutation(api.loans.decline, { loanId });
    expect(await statusOf(t, loanId)).toBe("declined");
  });
});

describe("loan lists", () => {
  test("borrower and lender each see their side, with names only and the moves they may make", async () => {
    const t = setupBackend();
    const { lender, borrower, toolId } = await lendingScene(t);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: daysFromToday(1), endDate: daysFromToday(2) });

    const [asBorrower] = await borrower.as.query(api.loans.mine, {});
    const [asLender] = await lender.as.query(api.loans.incoming, {});
    expect(asBorrower).toMatchObject({
      _id: loanId,
      toolName: drill.name,
      viewerRole: "borrower",
      lender: { name: "Alice", trustedLender: false },
      nextStatuses: ["cancelled"],
      isOverdue: false,
      activity: [],
    });
    expect(asLender).toMatchObject({ viewerRole: "lender", borrower: { name: "Bob" }, nextStatuses: ["approved", "declined"] });
    expect(JSON.stringify([asBorrower, asLender])).not.toContain("@example.com");
    expect(await lender.as.query(api.loans.mine, {})).toEqual([]);
  });

  test("an approved loan past its end date is overdue", async () => {
    const t = setupBackend();
    const { lender, borrower, toolId } = await lendingScene(t);
    await insertLoan(t, { toolId, borrowerId: borrower.id, status: "approved", startDate: daysFromToday(-6), endDate: daysFromToday(-2) });
    const [row] = await lender.as.query(api.loans.incoming, {});
    expect(row).toMatchObject({ isOverdue: true, daysOverdue: 2, nextStatuses: ["returned"] });
  });
});
