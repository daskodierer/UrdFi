import { describe, expect, test } from "bun:test";

import {
  isSameCalendarDay,
  isSameCalendarMonth,
  parseLocalDate,
  toDateKey,
} from "./dates";

describe("parseLocalDate", () => {
  test("parses a civil date in local time (no UTC midnight shift)", () => {
    const date = parseLocalDate("2026-06-01");

    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(5);
    expect(date.getDate()).toBe(1);
  });

  test("round-trips through toDateKey", () => {
    expect(toDateKey(parseLocalDate("2026-12-31"))).toBe("2026-12-31");
  });
});

describe("isSameCalendarMonth", () => {
  test("keeps the first of the month in that month", () => {
    expect(isSameCalendarMonth("2026-06-01", new Date(2026, 5, 15))).toBe(true);
  });

  test("excludes the last day of the previous month", () => {
    expect(isSameCalendarMonth("2026-05-31", new Date(2026, 5, 15))).toBe(false);
  });
});

describe("isSameCalendarDay", () => {
  test("matches the same civil day", () => {
    expect(isSameCalendarDay("2026-06-01", new Date(2026, 5, 1))).toBe(true);
    expect(isSameCalendarDay("2026-06-02", new Date(2026, 5, 1))).toBe(false);
  });
});
