import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireOwnedTool, requireUser } from "./lib/auth";
import { todayUtc } from "./lib/dates";
import { appError } from "./lib/errors";
import { toolAvailability, withdrawTool } from "./lib/lending";
import { toToolRow, vPublicTool, vToolRow } from "./lib/rows";
import { LIMITS, vCategory, vCondition, type Category, type Condition } from "./model";

const LIST_LIMIT = 200;

const toolFields = {
  name: v.string(),
  category: vCategory,
  condition: vCondition,
  description: v.string(),
};

function cleanToolFields(fields: { name: string; category: Category; condition: Condition; description: string }) {
  const name = fields.name.trim();
  const description = fields.description.trim();
  if (name.length === 0 || name.length > LIMITS.toolNameMax) {
    throw appError("INVALID_INPUT", `Name must be 1 to ${LIMITS.toolNameMax} characters.`);
  }
  if (description.length > LIMITS.toolDescriptionMax) {
    throw appError("INVALID_INPUT", `Description must be at most ${LIMITS.toolDescriptionMax} characters.`);
  }
  return { name, category: fields.category, condition: fields.condition, description };
}

// Public landing page. No auth, so it returns only name and category of tools
// that are free right now: never the owner, the description or any loan data.
export const listPublic = query({
  args: {},
  returns: v.array(vPublicTool),
  handler: async (ctx) => {
    const today = todayUtc();
    const tools = await ctx.db.query("tools").order("desc").take(LIST_LIMIT);
    const rows = await Promise.all(
      tools.map(async (tool) => ({ tool, ...(await toolAvailability(ctx, tool._id, today)) })),
    );
    return rows
      .filter((row) => row.availability === "available")
      .map(({ tool }) => ({ _id: tool._id, name: tool.name, category: tool.category }));
  },
});

export const list = query({
  args: { category: v.optional(vCategory) },
  returns: v.array(vToolRow),
  handler: async (ctx, { category }) => {
    const user = await requireUser(ctx);
    const today = todayUtc();
    const tools =
      category === undefined
        ? await ctx.db.query("tools").order("desc").take(LIST_LIMIT)
        : await ctx.db
            .query("tools")
            .withIndex("by_category", (q) => q.eq("category", category))
            .order("desc")
            .take(LIST_LIMIT);
    return await Promise.all(tools.map((tool) => toToolRow(ctx, tool, user._id, today)));
  },
});

export const mine = query({
  args: {},
  returns: v.array(vToolRow),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const today = todayUtc();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(tools.map((tool) => toToolRow(ctx, tool, user._id, today)));
  },
});

export const create = mutation({
  args: toolFields,
  returns: v.id("tools"),
  handler: async (ctx, fields) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("tools", { ownerId: user._id, ...cleanToolFields(fields) });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  returns: v.null(),
  handler: async (ctx, { toolId, ...fields }) => {
    await requireOwnedTool(ctx, toolId);
    await ctx.db.patch(toolId, cleanToolFields(fields));
    return null;
  },
});

// Refused while a loan is approved; pending requests are declined and their borrowers told.
export const remove = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const { tool } = await requireOwnedTool(ctx, toolId);
    await withdrawTool(ctx, tool);
    return null;
  },
});
