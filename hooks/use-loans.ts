import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/lib/errors";
import { useSignedInArgs } from "./use-current-user";

export type LoanRow = FunctionReturnType<typeof api.loans.mine>[number];

const toastError = (error: unknown) => toast.error(errorMessage(error));

// Loans where the viewer is the borrower, newest first.
export function useMyRequests() {
  return useQuery(convexQuery(api.loans.mine, useSignedInArgs({})));
}

// Loans on the viewer's tools, newest first. Pending ones have nextStatuses ["approved", "declined"].
export function useIncomingRequests() {
  return useQuery(convexQuery(api.loans.incoming, useSignedInArgs({})));
}

export function useRequestLoan() {
  return useMutation({ mutationFn: useConvexMutation(api.loans.request), onError: toastError });
}

export function useApproveLoan() {
  return useMutation({ mutationFn: useConvexMutation(api.loans.approve), onError: toastError });
}

export function useDeclineLoan() {
  return useMutation({ mutationFn: useConvexMutation(api.loans.decline), onError: toastError });
}

export function useCancelLoan() {
  return useMutation({ mutationFn: useConvexMutation(api.loans.cancel), onError: toastError });
}

export function useMarkReturned() {
  return useMutation({ mutationFn: useConvexMutation(api.loans.markReturned), onError: toastError });
}
