import { Suspense } from "react";
import { ListSkeleton } from "@/components/list-states";
import { AllLoansView } from "./all-loans-view";

export default function AllLoansPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <AllLoansView />
    </Suspense>
  );
}
