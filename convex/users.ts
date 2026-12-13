import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getCurrentUser } from "./lib/auth";
import { appError } from "./lib/errors";
import { vRole } from "./model";

const NAME_MAX = 80;

// Called by the app after every sign-in. Creates the user on first sign-in and
// keeps name and email in sync with Clerk. Role and trust are never touched here.
export const store = mutation({
  args: {},
  returns: v.id("users"),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) throw appError("UNAUTHENTICATED", "Sign in to continue.");
    if (!identity.email) {
      throw appError("INVALID_INPUT", "Your sign-in token has no email. Add it to the Clerk \"convex\" JWT template.");
    }
    const email = identity.email;
    const name = (identity.name ?? identity.nickname ?? email.split("@")[0]).trim().slice(0, NAME_MAX);

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();
    if (existing !== null) {
      if (existing.name !== name || existing.email !== email) {
        await ctx.db.patch(existing._id, { name, email });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      role: "user",
      trustedLender: false,
    });
  },
});

export const vCurrentUser = v.object({
  _id: v.id("users"),
  name: v.string(),
  email: v.string(),
  role: vRole,
  trustedLender: v.boolean(),
});

// Null while signed out, or until `store` has run for this identity.
export const me = query({
  args: {},
  returns: v.union(vCurrentUser, v.null()),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (user === null) return null;
    return {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

// Roles are granted only from the server side:
//   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
export const setRole = internalMutation({
  args: { email: v.string(), role: vRole },
  returns: v.object({ userId: v.id("users"), role: vRole }),
  handler: async (ctx, { email, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (user === null) throw appError("NOT_FOUND", `No user with that email has signed in yet.`);
    await ctx.db.patch(user._id, { role });
    return { userId: user._id, role };
  },
});
