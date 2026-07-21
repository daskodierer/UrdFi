import { describe, expect, test } from "bun:test";

import { formatDateOnly } from "./format-date";

describe("formatDateOnly", () => {
  test("builds the date from local components, not UTC midnight", () => {
    // Constructing the expected value the same local way it should: this fails
    // if the implementation regresses to new Date("YYYY-MM-DD") (UTC parse).
    expect(formatDateOnly("2026-03-09")).toBe(
      new Date(2026, 2, 9).toLocaleDateString(),
    );
  });

  test("reads only the date portion of a longer string", () => {
    expect(formatDateOnly("2026-03-09T23:30:00.000Z")).toBe(
      new Date(2026, 2, 9).toLocaleDateString(),
    );
  });

  test("falls back to the default parse for non-date input", () => {
    expect(formatDateOnly("not-a-date")).toBe(
      new Date("not-a-date").toLocaleDateString(),
    );
  });
});
