import type { LoanStatus } from "@/convex/model";
import type { LoanRow as LoanRowData } from "@/hooks/use-loans";
import { SectionHeading } from "./list-states";
import { LoanRow } from "./loan-row";

type Group = { title: string; statuses: LoanStatus[] };

// Overdue loans first inside each group, then the backend's newest-first order.
const byUrgency = (a: LoanRowData, b: LoanRowData) => b.daysOverdue - a.daysOverdue;

export function GroupedLoanList({ loans, pendingTitle }: { loans: LoanRowData[]; pendingTitle: string }) {
  const groups: Group[] = [
    { title: pendingTitle, statuses: ["pending"] },
    { title: "Active loans", statuses: ["approved"] },
    { title: "Past", statuses: ["returned", "declined", "cancelled"] },
  ];
  return (
    <div>
      {groups.map((group) => {
        const rows = loans.filter((loan) => group.statuses.includes(loan.status)).sort(byUrgency);
        if (rows.length === 0) return null;
        return (
          <section key={group.title} aria-label={group.title}>
            <SectionHeading title={group.title} count={rows.length} />
            <LoanList loans={rows} />
          </section>
        );
      })}
    </div>
  );
}

export function LoanList({ loans }: { loans: LoanRowData[] }) {
  return (
    <ul className="divide-y divide-border border-b">
      {loans.map((loan) => (
        <li key={loan._id}>
          <LoanRow loan={loan} />
        </li>
      ))}
    </ul>
  );
}
