import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { vAvailability, vCategory, vCondition } from "../model";
import { toolAvailability } from "./lending";

// Read models returned to the UI. Each one carries exactly what a screen needs
// and nothing about other users beyond a display name.

const vDateRange = v.object({ startDate: v.string(), endDate: v.string() });

export const vToolRow = v.object({
  _id: v.id("tools"),
  _creationTime: v.number(),
  name: v.string(),
  category: vCategory,
  condition: vCondition,
  description: v.string(),
  owner: v.object({ name: v.string(), trustedLender: v.boolean() }),
  isMine: v.boolean(),
  availability: vAvailability,
  bookedRanges: v.array(vDateRange),
});
export type ToolRow = Infer<typeof vToolRow>;

export async function toToolRow(
  ctx: QueryCtx,
  tool: Doc<"tools">,
  viewerId: Id<"users">,
  today: string,
): Promise<ToolRow> {
  const [owner, { availability, bookedRanges }] = await Promise.all([
    ctx.db.get(tool.ownerId),
    toolAvailability(ctx, tool._id, today),
  ]);
  return {
    _id: tool._id,
    _creationTime: tool._creationTime,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
    owner: { name: owner?.name ?? "Unknown neighbor", trustedLender: owner?.trustedLender ?? false },
    isMine: tool.ownerId === viewerId,
    availability,
    bookedRanges,
  };
}

export const vPublicTool = v.object({ _id: v.id("tools"), name: v.string(), category: vCategory });
