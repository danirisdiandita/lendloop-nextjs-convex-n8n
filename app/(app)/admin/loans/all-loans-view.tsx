"use client";

import { ListChecks } from "lucide-react";
import { AdminOnly } from "@/components/admin-only";
import { FilterMenu } from "@/components/filter-menu";
import { EmptyState } from "@/components/list-states";
import { LoanList } from "@/components/loan-list";
import { PageHeader } from "@/components/page-header";
import { QueryView } from "@/components/query-view";
import { LOAN_STATUSES, LOAN_STATUS_LABELS } from "@/convex/model";
import { useAllLoans } from "@/hooks/use-admin";
import { parseLiteral, useSearchParam } from "@/hooks/use-search-param";

export function AllLoansView() {
  const [statusParam, setStatus] = useSearchParam("status");
  const status = parseLiteral(LOAN_STATUSES, statusParam);
  const loans = useAllLoans(status);

  return (
    <>
      <PageHeader title="All loans">
        <FilterMenu
          label="Status"
          allLabel="All statuses"
          values={LOAN_STATUSES}
          labels={LOAN_STATUS_LABELS}
          value={status}
          onChange={(next) => setStatus(next ?? null)}
        />
      </PageHeader>
      <AdminOnly>
        <QueryView
          query={loans}
          empty={
            <EmptyState
              icon={ListChecks}
              title={status ? `No ${LOAN_STATUS_LABELS[status].toLowerCase()} loans.` : "No loans yet."}
            />
          }
        >
          {(rows) => <LoanList loans={rows} />}
        </QueryView>
      </AdminOnly>
    </>
  );
}
