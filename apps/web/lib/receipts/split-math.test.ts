import { describe, expect, test } from "bun:test";

import { computeReceiptSplit } from "./split-math";
import type { ReceiptItem } from "./schema";

function item(input: Partial<ReceiptItem>): ReceiptItem {
  return {
    assignments: [],
    grossLineTotal: 0,
    id: "item-1",
    lineDiscount: 0,
    name: "Item",
    quantity: 1,
    ...input,
  };
}

describe("computeReceiptSplit", () => {
  test("splits equal assignments", () => {
    const result = computeReceiptSplit({
      currency: "USD",
      items: [
        item({
          grossLineTotal: 30,
          assignments: [
            { finalShare: 0, mode: "equal", personName: "Alice", value: 1 },
            { finalShare: 0, mode: "equal", personName: "Ben", value: 1 },
            { finalShare: 0, mode: "equal", personName: "Me", value: 1 },
          ],
        }),
      ],
    });

    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 10 },
      { personName: "Ben", totalDue: 10 },
      { personName: "Me", totalDue: 10 },
    ]);
    expect(result.totalPaid).toBe(30);
  });

  test("supports fixed and weighted item shares", () => {
    const result = computeReceiptSplit({
      currency: "USD",
      items: [
        item({
          grossLineTotal: 40,
          assignments: [
            { finalShare: 0, mode: "fixed", personName: "Alice", value: 10 },
            { finalShare: 0, mode: "share", personName: "Ben", value: 2 },
            { finalShare: 0, mode: "share", personName: "Me", value: 1 },
          ],
        }),
      ],
    });

    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 10 },
      { personName: "Ben", totalDue: 20 },
      { personName: "Me", totalDue: 10 },
    ]);
  });

  test("allocates global discount, tax, and service proportionally", () => {
    const result = computeReceiptSplit({
      currency: "USD",
      globalDiscount: 10,
      items: [
        item({
          grossLineTotal: 100,
          assignments: [
            { finalShare: 0, mode: "fixed", personName: "Alice", value: 60 },
            { finalShare: 0, mode: "fixed", personName: "Me", value: 40 },
          ],
        }),
      ],
      serviceCharge: 5,
      tax: 5,
    });

    expect(result.totalPaid).toBe(100);
    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 60 },
      { personName: "Me", totalDue: 40 },
    ]);
  });

  test("rounds member totals back to the paid total", () => {
    const result = computeReceiptSplit({
      currency: "USD",
      items: [
        item({
          grossLineTotal: 10,
          assignments: [
            { finalShare: 0, mode: "equal", personName: "Alice", value: 1 },
            { finalShare: 0, mode: "equal", personName: "Ben", value: 1 },
            { finalShare: 0, mode: "equal", personName: "Me", value: 1 },
          ],
        }),
      ],
    });
    const sum = result.memberTotals.reduce(
      (total, member) => total + member.totalDue,
      0,
    );

    expect(sum).toBe(result.totalPaid);
    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 3.34 },
      { personName: "Ben", totalDue: 3.33 },
      { personName: "Me", totalDue: 3.33 },
    ]);
  });

  test("warns on unassigned items", () => {
    const result = computeReceiptSplit({
      currency: "USD",
      items: [item({ grossLineTotal: 12 })],
    });

    expect(result.warnings?.[0]?.code).toBe("unassigned-item");
    expect(result.memberTotals).toEqual([]);
  });

  test("splits 0-decimal currencies into whole units", () => {
    const result = computeReceiptSplit({
      currency: "IDR",
      items: [
        item({
          grossLineTotal: 100_000,
          assignments: [
            { finalShare: 0, mode: "equal", personName: "Alice", value: 1 },
            { finalShare: 0, mode: "equal", personName: "Ben", value: 1 },
            { finalShare: 0, mode: "equal", personName: "Me", value: 1 },
          ],
        }),
      ],
    });

    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 33_334 },
      { personName: "Ben", totalDue: 33_333 },
      { personName: "Me", totalDue: 33_333 },
    ]);
    expect(result.totalPaid).toBe(100_000);
  });

  test("flags a subtotal/item mismatch instead of overcharging member[0]", () => {
    const result = computeReceiptSplit({
      currency: "USD",
      // Subtotal overrides the item sum (30) by a non-rounding margin.
      subtotal: 50,
      items: [
        item({
          grossLineTotal: 30,
          assignments: [
            { finalShare: 0, mode: "fixed", personName: "Alice", value: 15 },
            { finalShare: 0, mode: "fixed", personName: "Me", value: 15 },
          ],
        }),
      ],
    });

    // Member totals stay item-derived; the gap is surfaced, not absorbed.
    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 15 },
      { personName: "Me", totalDue: 15 },
    ]);
    expect(result.totalPaid).toBe(50);
    expect(
      result.warnings?.some((warning) => warning.code === "totals-mismatch"),
    ).toBe(true);
  });
});

