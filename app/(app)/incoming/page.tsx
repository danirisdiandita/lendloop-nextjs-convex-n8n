"use client";

import { Inbox } from "lucide-react";
import { EmptyState } from "@/components/list-states";
import { GroupedLoanList } from "@/components/loan-list";
import { NewListingButton } from "@/components/new-listing-button";
import { PageHeader } from "@/components/page-header";
import { QueryView } from "@/components/query-view";
import { useIncomingRequests } from "@/hooks/use-loans";

export default function IncomingRequestsPage() {
  const incoming = useIncomingRequests();
  return (
    <>
      <PageHeader title="Incoming requests" />
      <QueryView
        query={incoming}
        empty={
          <EmptyState
            icon={Inbox}
            title="No one has asked to borrow your tools yet."
            action={<NewListingButton />}
          />
        }
      >
        {(loans) => <GroupedLoanList loans={loans} pendingTitle="Needs your response" />}
      </QueryView>
    </>
  );
}
