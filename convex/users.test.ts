import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { setupBackend, signUp } from "./test.setup";

test("store creates a plain user on first sign-in and is idempotent", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  const again = await alice.as.mutation(api.users.store, {});
  expect(again).toBe(alice.id);
  expect(await alice.as.query(api.users.me, {})).toEqual({
    _id: alice.id,
    name: "Alice",
    email: "alice@example.com",
    role: "user",
    trustedLender: false,
  });
  const userCount = await t.run(async (ctx) => (await ctx.db.query("users").collect()).length);
  expect(userCount).toBe(1);
});

test("me is null when signed out", async () => {
  const t = setupBackend();
  expect(await t.query(api.users.me, {})).toBeNull();
});

test("store refuses an anonymous caller", async () => {
  const t = setupBackend();
  await expect(t.mutation(api.users.store, {})).rejects.toThrow(/Sign in/);
});

test("roles come only from the server-side setRole, and sign-in never resets them", async () => {
  const t = setupBackend();
  const alice = await signUp(t, "Alice");
  await t.mutation(internal.users.setRole, { email: alice.email, role: "admin" });
  await alice.as.mutation(api.users.store, {});
  expect((await alice.as.query(api.users.me, {}))?.role).toBe("admin");
});

test("store refuses an email Clerk has not verified, and stores emails lowercased", async () => {
  const t = setupBackend();
  const identity = { subject: "eve", issuer: "https://clerk.test", tokenIdentifier: "https://clerk.test|eve" };
  await expect(
    t.withIdentity({ ...identity, email: "Eve@Example.com", emailVerified: false }).mutation(api.users.store, {}),
  ).rejects.toThrow(/Verify your email/);

  const eve = t.withIdentity({ ...identity, email: "Eve@Example.com", emailVerified: true });
  await eve.mutation(api.users.store, {});
  expect((await eve.query(api.users.me, {}))?.email).toBe("eve@example.com");
  await t.mutation(internal.users.setRole, { email: "EVE@example.com", role: "admin" });
  expect((await eve.query(api.users.me, {}))?.role).toBe("admin");
});

test("setRole reports an unknown email", async () => {
  const t = setupBackend();
  await expect(
    t.mutation(internal.users.setRole, { email: "nobody@example.com", role: "admin" }),
  ).rejects.toThrow(/No user/);
});
