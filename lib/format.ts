import { daysBetween, todayUtc } from "@/convex/lib/dates";
import type { LoanRow } from "@/hooks/use-loans";

// Loan days are UTC calendar days (see convex/lib/dates.ts), so they are always formatted in UTC.
const dayShort = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const timestamp = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const formatDay = (day: string) => dayLong.format(utc(day));

export function formatDayRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return dayShort.format(utc(startDate));
  return `${dayShort.format(utc(startDate))} – ${dayShort.format(utc(endDate))}`;
}

export const formatTimestamp = (ms: number) => timestamp.format(ms);

export function pluralDays(count: number): string {
  return `${count} ${count === 1 ? "day" : "days"}`;
}

export function relativeDay(day: string, today: string): string {
  return relative.format(daysBetween(today, day), "day");
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

export function relativeTime(at: number, now: number): string {
  const elapsed = at - now;
  for (const [unit, ms] of UNITS) {
    if (Math.abs(elapsed) >= ms) return relative.format(Math.round(elapsed / ms), unit);
  }
  return "just now";
}

type LoanTimingInput = Pick<LoanRow, "status" | "startDate" | "endDate" | "daysOverdue" | "returnedAt">;

// One short cue per loan for list rows: what happens next, or how late it is.
export function loanTiming(loan: LoanTimingInput, now: number): string | null {
  const today = todayUtc(now);
  switch (loan.status) {
    case "pending":
      return loan.startDate < today ? "Start date passed" : `Starts ${relativeDay(loan.startDate, today)}`;
    case "approved":
      if (loan.daysOverdue > 0) return `${pluralDays(loan.daysOverdue)} overdue`;
      if (loan.startDate > today) return `Starts ${relativeDay(loan.startDate, today)}`;
      return `Due back ${relativeDay(loan.endDate, today)}`;
    case "returned":
      return loan.returnedAt === undefined ? null : capitalize(`returned ${relativeTime(loan.returnedAt, now)}`);
    case "declined":
    case "cancelled":
      return null;
  }
}
