/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { api, internal } from "./_generated/api";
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
