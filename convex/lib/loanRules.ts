import { LIMITS, LOAN_STATUS_LABELS, type Availability, type LoanStatus } from "../model";
import { addDays, daysBetween, isIsoDate, type DateRange } from "./dates";
import { appError } from "./errors";

export type Party = "borrower" | "lender";

// "system" is the app acting for the lender: declining requests that overlap a
// loan the lender just approved, and declining requests when a tool is removed.
export type Actor = Party | "system";

export const TRANSITIONS: Record<LoanStatus, Partial<Record<LoanStatus, readonly Actor[]>>> = {
  pending: { approved: ["lender"], declined: ["lender", "system"], cancelled: ["borrower"] },
  approved: { returned: ["lender", "borrower"] },
  declined: {},
  cancelled: {},
  returned: {},
};

export function nextStatuses(from: LoanStatus, actor: Actor): LoanStatus[] {
  return (Object.keys(TRANSITIONS[from]) as LoanStatus[]).filter((to) =>
    TRANSITIONS[from][to]?.includes(actor),
  );
}

export function assertTransition(from: LoanStatus, to: LoanStatus, actor: Actor): void {
  const allowed = TRANSITIONS[from][to];
  if (allowed === undefined) {
    throw appError("CONFLICT", `This request is already ${LOAN_STATUS_LABELS[from].toLowerCase()}.`);
  }
  if (!allowed.includes(actor)) {
    throw appError("FORBIDDEN", `Only the ${allowed.join(" or ")} can do that.`);
  }
}

export function recipientOf(actor: Actor): Party {
  return actor === "borrower" ? "lender" : "borrower";
}

export const LOAN_EVENTS = {
  pending: "loan.requested",
  approved: "loan.approved",
  declined: "loan.declined",
  cancelled: "loan.cancelled",
  returned: "loan.returned",
} as const satisfies Record<LoanStatus, string>;
export type LoanEvent = (typeof LOAN_EVENTS)[LoanStatus];

export function assertRequestDates(range: DateRange, today: string): void {
  if (!isIsoDate(range.startDate) || !isIsoDate(range.endDate)) {
    throw appError("INVALID_INPUT", "Dates must be valid calendar days (YYYY-MM-DD).");
  }
  if (range.endDate < range.startDate) {
    throw appError("INVALID_INPUT", "The end date must be on or after the start date.");
  }
  if (range.startDate < today) {
    throw appError("INVALID_INPUT", "The start date can't be in the past.");
  }
  if (range.startDate > addDays(today, LIMITS.requestHorizonDays)) {
    throw appError("INVALID_INPUT", `A loan can start at most ${LIMITS.requestHorizonDays} days from today.`);
  }
  if (daysBetween(range.startDate, range.endDate) + 1 > LIMITS.loanDaysMax) {
    throw appError("INVALID_INPUT", `A loan can last at most ${LIMITS.loanDaysMax} days.`);
  }
}

type LoanDates = DateRange & { status: LoanStatus };

// Nothing expires a request whose start date has passed, so it is treated as
// lapsed: it can't be approved and no longer marks the tool as requested.
export function isLapsedRequest(loan: LoanDates, today: string): boolean {
  return loan.status === "pending" && loan.startDate < today;
}

export function movesFor(loan: LoanDates, actor: Actor, today: string): LoanStatus[] {
  return nextStatuses(loan.status, actor).filter((to) => to !== "approved" || !isLapsedRequest(loan, today));
}

export function daysOverdue(loan: LoanDates, today: string): number {
  return loan.status === "approved" && loan.endDate < today ? daysBetween(loan.endDate, today) : 0;
}

// An approved loan that has started (including an overdue one) means the tool is out.
// An approved loan that starts later only blocks its own dates.
export function availabilityOf(approved: DateRange[], pending: DateRange[], today: string): Availability {
  if (approved.some((loan) => loan.startDate <= today)) return "on_loan";
  if (pending.some((loan) => loan.startDate >= today)) return "requested";
  return "available";
}

export function partyOf(
  loan: { borrowerId: string; lenderId: string },
  userId: string,
): Party | null {
  if (loan.borrowerId === userId) return "borrower";
  if (loan.lenderId === userId) return "lender";
  return null;
}
