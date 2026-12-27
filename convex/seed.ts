import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { addDays, todayUtc } from "./lib/dates";
import type { Category, Condition, LoanStatus } from "./model";

// Inserts directly, so no notifications go out. One transaction, so finding one
// seeded user means the whole seed already ran.

export const SEED_ISSUER = "https://seed.lendloop.local";

const people = [
  { key: "alice", name: "Alice Moreau", trustedLender: true },
  { key: "bob", name: "Bob Okafor", trustedLender: false },
  { key: "carol", name: "Carol Lindqvist", trustedLender: false },
] as const;
type Person = (typeof people)[number]["key"];

const tools: { owner: Person; name: string; category: Category; condition: Condition; description: string }[] = [
  { owner: "alice", name: "Cordless drill", category: "power_tools", condition: "good", description: "18V with two batteries and a bit set." },
  { owner: "alice", name: "Hedge trimmer", category: "garden", condition: "fair", description: "Electric, 50 cm blade. Bring an extension cord." },
  { owner: "bob", name: "Camping stove", category: "camping", condition: "good", description: "Two burners, runs on standard gas canisters." },
  { owner: "bob", name: "Pressure washer", category: "cleaning", condition: "new", description: "130 bar, patio cleaner attachment included." },
  { owner: "carol", name: "Stand mixer", category: "kitchen", condition: "good", description: "5 L bowl, whisk and dough hook." },
  { owner: "carol", name: "Socket set", category: "hand_tools", condition: "worn", description: "Metric, 4 to 24 mm." },
];

const loans: { tool: string; borrower: Person; status: LoanStatus; startInDays: number; endInDays: number }[] = [
  { tool: "Cordless drill", borrower: "bob", status: "pending", startInDays: 2, endInDays: 4 },
  { tool: "Camping stove", borrower: "carol", status: "approved", startInDays: -1, endInDays: 3 },
  { tool: "Socket set", borrower: "bob", status: "approved", startInDays: -10, endInDays: -3 },
  { tool: "Pressure washer", borrower: "alice", status: "returned", startInDays: -20, endInDays: -17 },
  { tool: "Hedge trimmer", borrower: "carol", status: "declined", startInDays: 5, endInDays: 6 },
];

export const run = internalMutation({
  args: {},
  returns: v.object({
    created: v.boolean(),
    users: v.array(v.object({ name: v.string(), email: v.string(), tokenIdentifier: v.string() })),
    overdueLoanId: v.union(v.id("loans"), v.null()),
  }),
  handler: async (ctx) => {
    const tokenOf = (key: Person) => `${SEED_ISSUER}|${key}`;
    const summary = people.map(({ key, name }) => ({ name, email: `${key}@example.com`, tokenIdentifier: tokenOf(key) }));

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenOf("alice")))
      .unique();
    if (existing !== null) return { created: false, users: summary, overdueLoanId: null };

    const userIds = {} as Record<Person, Id<"users">>;
    for (const { key, name, trustedLender } of people) {
      userIds[key] = await ctx.db.insert("users", {
        tokenIdentifier: tokenOf(key),
        name,
        email: `${key}@example.com`,
        role: "user",
        trustedLender,
      });
    }

    const toolIds = new Map<string, { id: Id<"tools">; ownerId: Id<"users"> }>();
    for (const { owner, ...fields } of tools) {
      const id = await ctx.db.insert("tools", { ownerId: userIds[owner], ...fields });
      toolIds.set(fields.name, { id, ownerId: userIds[owner] });
    }

    const today = todayUtc();
    const now = Date.now();
    let overdueLoanId: Id<"loans"> | null = null;
    for (const loan of loans) {
      const tool = toolIds.get(loan.tool)!;
      const endDate = addDays(today, loan.endInDays);
      const id = await ctx.db.insert("loans", {
        toolId: tool.id,
        toolName: loan.tool,
        borrowerId: userIds[loan.borrower],
        lenderId: tool.ownerId,
        startDate: addDays(today, loan.startInDays),
        endDate,
        status: loan.status,
        ...(loan.status === "pending" ? {} : { decidedAt: now }),
        ...(loan.status === "returned" ? { returnedAt: now } : {}),
      });
      if (loan.status === "approved" && endDate < today) overdueLoanId = id;
    }
    return { created: true, users: summary, overdueLoanId };
  },
});
