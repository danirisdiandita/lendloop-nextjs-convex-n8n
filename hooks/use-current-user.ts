import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import { useConvexAuth } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/lib/errors";

export type CurrentUser = NonNullable<FunctionReturnType<typeof api.users.me>>;

export function useCurrentUser() {
  return useQuery(convexQuery(api.users.me, {}));
}

export function useIsAdmin(): boolean {
  return useCurrentUser().data?.role === "admin";
}

export function useStoreUserEffect() {
  const { isAuthenticated } = useConvexAuth();
  const storeUser = useConvexMutation(api.users.store);
  useEffect(() => {
    if (!isAuthenticated) return;
    storeUser({}).catch((error: unknown) => toast.error(errorMessage(error)));
  }, [isAuthenticated, storeUser]);
}

// Gate on the user row, not on Clerk auth, because requireUser throws until users.store has run.
export function useSignedInArgs<Args>(args: Args): Args | "skip" {
  return useCurrentUser().data ? args : "skip";
}
