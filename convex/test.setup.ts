/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { addDays, todayUtc } from "./lib/dates";
import type { LoanStatus } from "./model";
import schema from "./schema";

export const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.test.ts"]);

export const TEST_SECRETS = {
  CONVEX_TO_N8N_SECRET: "test-convex-to-n8n-secret",
  N8N_TO_CONVEX_SECRET: "test-n8n-to-convex-secret",
  N8N_WEBHOOK_URL: "https://n8n.test/webhook/lendloop-request",
  CLERK_JWT_ISSUER_DOMAIN: "https://clerk.test",
};

export function setupBackend() {
  for (const [name, value] of Object.entries(TEST_SECRETS)) process.env[name] = value;
  return convexTest(schema, modules);
}

export type TestBackend = ReturnType<typeof setupBackend>;

export async function signUp(
  t: TestBackend,
  name: string,
  options: { admin?: boolean } = {},
) {
  const subject = name.toLowerCase();
  const email = `${subject}@example.com`;
  const as = t.withIdentity({
    name,
    email,
    subject,
    issuer: "https://clerk.test",
    tokenIdentifier: `https://clerk.test|${subject}`,
  });
  const id = await as.mutation(api.users.store, {});
  if (options.admin) await t.mutation(internal.users.setRole, { email, role: "admin" });
  return { id, as, name, email };
}

export const drill = {
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V, two batteries.",
} as const;

export async function insertLoan(
  t: TestBackend,
  loan: {
    toolId: Id<"tools">;
    borrowerId: Id<"users">;
    status: LoanStatus;
    startDate: string;
    endDate: string;
  },
) {
  return await t.run(async (ctx) => {
    const tool = await ctx.db.get(loan.toolId);
    if (tool === null) throw new Error("test tool missing");
    return await ctx.db.insert("loans", { ...loan, toolName: tool.name, lenderId: tool.ownerId });
  });
}

export function daysFromToday(days: number) {
  return addDays(todayUtc(), days);
}
