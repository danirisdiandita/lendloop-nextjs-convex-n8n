import type { ReactNode } from "react";
import { errorMessage } from "@/lib/errors";
import { ErrorState, ListSkeleton } from "./list-states";

type ListQuery<T> = {
  data: T[] | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => unknown;
};

// One place for the loading, error and empty branches every list screen needs.
export function QueryView<T>({
  query,
  empty,
  children,
}: {
  query: ListQuery<T>;
  empty: ReactNode;
  children: (rows: T[]) => ReactNode;
}) {
  if (query.error) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  if (query.isPending || query.data === undefined) return <ListSkeleton />;
  if (query.data.length === 0) return empty;
  return children(query.data);
}
