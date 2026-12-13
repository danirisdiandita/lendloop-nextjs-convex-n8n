import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { LoanStatus } from "@/convex/model";
import { errorMessage } from "@/lib/errors";
import { useCurrentUser } from "./use-current-user";

export type AdminUser = FunctionReturnType<typeof api.admin.listUsers>[number];

const toastError = (error: unknown) => toast.error(errorMessage(error));

// Admin queries wait until the viewer is known to be an admin, so a regular
// user's session never fires a request the backend would refuse.
function useAdminArgs<Args>(args: Args): Args | "skip" {
  return useCurrentUser().data?.role === "admin" ? args : "skip";
}

export function useAllLoans(status?: LoanStatus) {
  return useQuery(convexQuery(api.admin.allLoans, useAdminArgs(status ? { status } : {})));
}

export function useUsers() {
  return useQuery(convexQuery(api.admin.listUsers, useAdminArgs({})));
}

export function useRemoveListing() {
  return useMutation({ mutationFn: useConvexMutation(api.admin.removeTool), onError: toastError });
}

export function useSetTrustedLender() {
  return useMutation({ mutationFn: useConvexMutation(api.admin.setTrustedLender), onError: toastError });
}
