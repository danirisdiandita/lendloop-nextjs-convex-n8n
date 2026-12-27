import { addDays, daysBetween, rangesOverlap, todayUtc, type DateRange } from "@/convex/lib/dates";
import { LIMITS } from "@/convex/model";

// The calendar works in local Dates; the backend in UTC "YYYY-MM-DD" days. A picked
// calendar cell means that calendar day, so convert by local date parts, not by instant.
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function localDate(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

// The earliest start is whichever of the local and UTC "today" is later, so the
// picker never offers a day the backend would reject as past.
export function borrowWindow(now: number): { first: string; last: string } {
  const utcToday = todayUtc(now);
  const localToday = isoDay(new Date(now));
  return {
    first: localToday > utcToday ? localToday : utcToday,
    last: addDays(utcToday, LIMITS.requestHorizonDays),
  };
}

export function isBookable(day: string, booked: DateRange[], now: number): boolean {
  const { first, last } = borrowWindow(now);
  if (day < first || day > last) return false;
  return !booked.some((range) => rangesOverlap(range, { startDate: day, endDate: day }));
}

// Mirrors assertRequestDates and the overlap check in convex/loans.ts, so the
// dialog explains a bad range before the request is sent.
export function rangeProblem(range: DateRange, booked: DateRange[], now: number): string | null {
  const { first, last } = borrowWindow(now);
  if (range.endDate < range.startDate) return "The end date must be on or after the start date.";
  if (range.startDate < first) return "The start date can't be in the past.";
  if (range.startDate > last) return `A loan can start at most ${LIMITS.requestHorizonDays} days from today.`;
  if (daysBetween(range.startDate, range.endDate) + 1 > LIMITS.loanDaysMax) {
    return `A loan can last at most ${LIMITS.loanDaysMax} days.`;
  }
  if (booked.some((existing) => rangesOverlap(existing, range))) return "Those dates overlap a booked loan.";
  return null;
}
