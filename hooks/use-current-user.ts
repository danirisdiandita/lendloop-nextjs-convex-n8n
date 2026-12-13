import { convexQuery, useConvexMutation } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import { useConvexAuth } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/lib/errors";

export type CurrentUser = NonNullable<FunctionReturnType<typeof api.users.me>>;

// `data` is null while signed out and until the user row exists.
export function useCurrentUser() {
  return useQuery(convexQuery(api.users.me, {}));
}

export function useIsAdmin(): boolean {
  return useCurrentUser().data?.role === "admin";
}

// Mounted once in app/providers.tsx. Creates the Convex user on first sign-in
// and syncs name and email from Clerk on every later one.
export function useStoreUserEffect() {
  const { isAuthenticated } = useConvexAuth();
  const storeUser = useConvexMutation(api.users.store);
  useEffect(() => {
    if (!isAuthenticated) return;
    storeUser({}).catch((error: unknown) => toast.error(errorMessage(error)));
  }, [isAuthenticated, storeUser]);
}

// Args for a signed-in query, or "skip" until the user row exists, so no query
// runs before users.store has finished.
export function useSignedInArgs<Args>(args: Args): Args | "skip" {
  return useCurrentUser().data ? args : "skip";
}
