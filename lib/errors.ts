import { ConvexError } from "convex/values";
import type { AppErrorData } from "@/convex/lib/errors";

// Convex functions throw ConvexError({ code, message }) with a message written
// for users. Anything else is unexpected and gets a generic line.
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as Partial<AppErrorData> | undefined;
    if (typeof data?.message === "string") return data.message;
  }
  return "Something went wrong. Try again.";
}

export function errorCode(error: unknown): AppErrorData["code"] | undefined {
  if (error instanceof ConvexError) return (error.data as Partial<AppErrorData> | undefined)?.code;
  return undefined;
}
