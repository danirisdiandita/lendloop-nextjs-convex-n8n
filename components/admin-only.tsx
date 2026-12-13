"use client";

import { ShieldOff } from "lucide-react";
import type { ReactNode } from "react";
import { useCurrentUser } from "@/hooks/use-current-user";
import { EmptyState, ListSkeleton } from "./list-states";

// UX only: admin queries are skipped for non-admins and the backend rejects them anyway.
export function AdminOnly({ children }: { children: ReactNode }) {
  const me = useCurrentUser();
  if (me.data === undefined || me.data === null) return <ListSkeleton />;
  if (me.data.role !== "admin") return <EmptyState icon={ShieldOff} title="Only admins can see this page." />;
  return children;
}
