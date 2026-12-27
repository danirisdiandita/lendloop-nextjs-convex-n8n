import { describe, expect, test } from "vitest";
import { borrowWindow, isBookable, isoDay, localDate, rangeProblem } from "./borrow-range";

const NOON = Date.parse("2026-12-13T12:00:00Z");
const booked = [{ startDate: "2026-12-20", endDate: "2026-12-22" }];

test("isoDay and localDate round-trip a calendar day", () => {
  expect(isoDay(localDate("2026-03-09"))).toBe("2026-03-09");
});

test("the window runs from today to the request horizon", () => {
  expect(borrowWindow(NOON)).toEqual({ first: "2026-12-13", last: "2027-03-13" });
});

describe("isBookable", () => {
  test("refuses past days, days past the horizon and booked days", () => {
    expect(isBookable("2026-12-12", [], NOON)).toBe(false);
    expect(isBookable("2027-03-14", [], NOON)).toBe(false);
    expect(isBookable("2026-12-21", booked, NOON)).toBe(false);
    expect(isBookable("2026-12-23", booked, NOON)).toBe(true);
  });
});

describe("rangeProblem", () => {
  test("accepts a free range inside the limits", () => {
    expect(rangeProblem({ startDate: "2026-12-14", endDate: "2026-12-19" }, booked, NOON)).toBeNull();
  });

  test("explains each rule the backend enforces", () => {
    expect(rangeProblem({ startDate: "2026-12-12", endDate: "2026-12-14" }, [], NOON)).toMatch(/past/);
    expect(rangeProblem({ startDate: "2026-12-14", endDate: "2027-01-13" }, [], NOON)).toMatch(/at most 30 days/);
    expect(rangeProblem({ startDate: "2026-12-18", endDate: "2026-12-20" }, booked, NOON)).toMatch(/overlap/);
  });
});
