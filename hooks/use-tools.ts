import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Category } from "@/convex/model";
import { errorMessage } from "@/lib/errors";
import { useSignedInArgs } from "./use-current-user";

export type PublicTool = FunctionReturnType<typeof api.tools.listPublic>[number];
export type ToolRow = FunctionReturnType<typeof api.tools.list>[number];

const toastError = (error: unknown) => toast.error(errorMessage(error));

// Public landing page: name and category of tools free right now. No sign-in needed.
export function usePublicTools() {
  return useQuery(convexQuery(api.tools.listPublic, {}));
}

// Every tool with derived availability, owner name and trust badge, newest first.
export function useTools(category?: Category) {
  return useQuery(convexQuery(api.tools.list, useSignedInArgs(category ? { category } : {})));
}

export function useMyListings() {
  return useQuery(convexQuery(api.tools.mine, useSignedInArgs({})));
}

export function useCreateTool() {
  return useMutation({ mutationFn: useConvexMutation(api.tools.create), onError: toastError });
}

export function useUpdateTool() {
  return useMutation({ mutationFn: useConvexMutation(api.tools.update), onError: toastError });
}

export function useDeleteTool() {
  return useMutation({ mutationFn: useConvexMutation(api.tools.remove), onError: toastError });
}
