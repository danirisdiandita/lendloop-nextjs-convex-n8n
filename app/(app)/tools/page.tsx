import type { Metadata } from "next";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/list-states";
import { ToolsView } from "./tools-view";

export const metadata: Metadata = { title: "All tools · LendLoop" };

export default function ToolsPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ToolsView />
    </Suspense>
  );
}
