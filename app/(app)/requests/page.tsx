"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/list-states";
import { GroupedLoanList } from "@/components/loan-list";
import { PageHeader } from "@/components/page-header";
import { QueryView } from "@/components/query-view";
import { Button } from "@/components/ui/button";
import { useMyRequests } from "@/hooks/use-loans";

export default function MyRequestsPage() {
  const requests = useMyRequests();
  return (
    <>
      <PageHeader title="My requests" />
      <QueryView
        query={requests}
        empty={
          <EmptyState
            icon={ArrowUpRight}
            title="You haven't asked to borrow anything yet."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/tools">Browse tools</Link>
              </Button>
            }
          />
        }
      >
        {(loans) => <GroupedLoanList loans={loans} pendingTitle="Waiting for the lender" />}
      </QueryView>
    </>
  );
}
