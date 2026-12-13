import { describe, expect, test } from "vitest";
import { formatDayRange, loanTiming, pluralDays, relativeTime } from "./format";

const NOON = Date.parse("2026-12-13T12:00:00Z");
const loan = { startDate: "2026-12-10", endDate: "2026-12-14", daysOverdue: 0, returnedAt: undefined };

describe("loanTiming", () => {
  test("pending loans count down to the start, or say the start passed", () => {
    expect(loanTiming({ ...loan, status: "pending", startDate: "2026-12-15" }, NOON)).toBe("Starts in 2 days");
    expect(loanTiming({ ...loan, status: "pending", startDate: "2026-12-14" }, NOON)).toBe("Starts tomorrow");
    expect(loanTiming({ ...loan, status: "pending" }, NOON)).toBe("Start date passed");
  });

  test("approved loans show when they are due, or how late they are", () => {
    expect(loanTiming({ ...loan, status: "approved" }, NOON)).toBe("Due back tomorrow");
    expect(loanTiming({ ...loan, status: "approved", endDate: "2026-12-13" }, NOON)).toBe("Due back today");
    expect(loanTiming({ ...loan, status: "approved", daysOverdue: 1 }, NOON)).toBe("1 day overdue");
    expect(loanTiming({ ...loan, status: "approved", startDate: "2026-12-20", endDate: "2026-12-22" }, NOON)).toBe(
      "Starts in 7 days",
    );
  });

  test("closed loans say when they were returned and nothing otherwise", () => {
    expect(loanTiming({ ...loan, status: "returned", returnedAt: NOON - 2 * 86_400_000 }, NOON)).toBe(
      "Returned 2 days ago",
    );
    expect(loanTiming({ ...loan, status: "declined" }, NOON)).toBeNull();
  });
});

test("relativeTime picks the largest whole unit", () => {
  expect(relativeTime(NOON - 30_000, NOON)).toBe("just now");
  expect(relativeTime(NOON - 5 * 60_000, NOON)).toBe("5 minutes ago");
  expect(relativeTime(NOON - 2 * 86_400_000, NOON)).toBe("2 days ago");
});

test("formatDayRange collapses a single day and reads UTC days as written", () => {
  expect(formatDayRange("2026-12-01", "2026-12-01")).toBe("Dec 1");
  expect(formatDayRange("2026-12-30", "2027-01-02")).toBe("Dec 30 – Jan 2");
  expect(pluralDays(1)).toBe("1 day");
});
