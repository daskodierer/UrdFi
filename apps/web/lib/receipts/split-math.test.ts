import { describe, expect, test } from "bun:test";

import {
  computeItemsSubtotal,
  computeReceiptSplit,
  relabelReceiptCurrency,
} from "./split-math";
import type { ReceiptItem, ReceiptScanResult } from "./schema";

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
    expect(result.subtotal).toBe(50);
    expect(
      result.warnings?.some((warning) => warning.code === "totals-mismatch"),
    ).toBe(true);
  });

  test("leaves a derived subtotal undefined so item edits still recompute", () => {
    const assignments = [
      { finalShare: 0, mode: "equal" as const, personName: "Alice", value: 1 },
    ];
    const first = computeReceiptSplit({
      currency: "USD",
      items: [
        item({ assignments, grossLineTotal: 60, id: "item-1" }),
        item({ assignments, grossLineTotal: 40, id: "item-2" }),
      ],
    });

    expect(first.subtotal).toBe(undefined);
    expect(first.totalPaid).toBe(100);

    // Deleting a mis-scanned line and re-feeding the result, the way the scan
    // page does on every item edit, has to follow the items.
    const second = computeReceiptSplit({
      currency: "USD",
      items: first.items.filter((line) => line.id !== "item-2"),
      subtotal: first.subtotal,
    });

    expect(second.totalPaid).toBe(60);
    expect(second.memberTotals).toEqual([
      { personName: "Alice", totalDue: 60 },
    ]);
    expect(second.warnings).toEqual([]);
  });

  test("computeItemsSubtotal sums line totals net of item discounts", () => {
    expect(
      computeItemsSubtotal(
        [
          item({ grossLineTotal: 60, id: "item-1", lineDiscount: 10 }),
          item({ grossLineTotal: 40.5, id: "item-2" }),
        ],
        "USD",
      ),
    ).toBe(90.5);
  });
});

describe("relabelReceiptCurrency", () => {
  function scan(input: Partial<ReceiptScanResult> = {}): ReceiptScanResult {
    return {
      currency: "USD",
      items: [],
      memberTotals: [
        { personName: "Alex", totalDue: 12.5 },
        { personName: "Sam", totalDue: 9 },
      ],
      receipts: [],
      totalPaid: 21.5,
      ...input,
    };
  }

  test("re-expresses an itemless scan at a 0-decimal currency", () => {
    const result = relabelReceiptCurrency(scan(), "IDR");

    expect(result.currency).toBe("IDR");
    expect(result.memberTotals).toEqual([
      { personName: "Alex", totalDue: 13 },
      { personName: "Sam", totalDue: 9 },
    ]);
    expect(result.totalPaid).toBe(22);
  });

  test("keeps the member totals of an itemless share-text scan", () => {
    // The regression: re-running the split on an itemless scan derives member
    // totals from item assignments there are none of, wiping the whole split.
    const result = relabelReceiptCurrency(scan(), "IDR");

    expect(result.memberTotals.length).toBe(2);
    expect(result.totalPaid > 0).toBe(true);
  });

  test("rounds a printed subtotal and leaves an absent one absent", () => {
    expect(
      relabelReceiptCurrency(scan({ subtotal: 21.5 }), "IDR").subtotal,
    ).toBe(22);
    expect(relabelReceiptCurrency(scan(), "IDR").subtotal).toBe(undefined);
  });

  test("re-splits an item-backed scan at the new precision", () => {
    const source = computeReceiptSplit({
      currency: "USD",
      items: [
        item({
          grossLineTotal: 25.01,
          assignments: [
            { finalShare: 0, mode: "equal", personName: "Alex", value: 1 },
            { finalShare: 0, mode: "equal", personName: "Sam", value: 1 },
          ],
        }),
      ],
    });
    const result = relabelReceiptCurrency(source, "IDR");

    expect(result.currency).toBe("IDR");
    expect(result.totalPaid).toBe(25);
    expect(
      result.memberTotals.every((member) =>
        Number.isInteger(member.totalDue),
      ),
    ).toBe(true);
    expect(
      result.memberTotals.reduce((sum, member) => sum + member.totalDue, 0),
    ).toBe(25);
  });

  test("preserves rawTextExport through an item-backed relabel", () => {
    const source = computeReceiptSplit({
      currency: "USD",
      items: [
        item({
          grossLineTotal: 10,
          assignments: [
            { finalShare: 0, mode: "equal", personName: "Alex", value: 1 },
          ],
        }),
      ],
    });
    const result = relabelReceiptCurrency(
      { ...source, rawTextExport: "receipt text" },
      "IDR",
    );

    expect(result.rawTextExport).toBe("receipt text");
  });

  test("falls back to rounding when an item has no assignments array", () => {
    // coerceScanResult only shape-checks the top level, so an external OCR app
    // can post items that would throw inside splitItem.
    const malformed = {
      ...scan(),
      items: [{ name: "Coffee" } as unknown as ReceiptItem],
    };

    // Throwing here would fail the test outright: the OCR page calls this
    // straight from a click handler with no try/catch.
    expect(relabelReceiptCurrency(malformed, "IDR").memberTotals).toEqual([
      { personName: "Alex", totalDue: 13 },
      { personName: "Sam", totalDue: 9 },
    ]);
  });

  test("a same-currency relabel is a no-op on the amounts", () => {
    const result = relabelReceiptCurrency(scan(), "USD");

    expect(result.memberTotals).toEqual([
      { personName: "Alex", totalDue: 12.5 },
      { personName: "Sam", totalDue: 9 },
    ]);
    expect(result.totalPaid).toBe(21.5);
  });
});
