import { describe, expect, test } from "bun:test";

import {
  formatShareDetailsText,
  parseCurrencyAmount,
  parseShareDetailsText,
} from "./share-text";

describe("parseCurrencyAmount", () => {
  test("parses common currency formats", () => {
    expect(parseCurrencyAmount("IDR 12,345")).toBe(12345);
    expect(parseCurrencyAmount("Rp 12.345")).toBe(12345);
    expect(parseCurrencyAmount("$12.34")).toBe(12.34);
    expect(parseCurrencyAmount("-$5.00")).toBe(-5);
  });
});

describe("share-details text", () => {
  test("imports member total lines as source of truth", () => {
    const result = parseShareDetailsText(`
Warung Sari
Subtotal: Rp 120.000
Discount: -Rp 20.000
Total Paid: Rp 110.000

Alice - Total due: Rp 55.000
Me - Total due: Rp 55.000
`);

    expect(result.currency).toBe("IDR");
    expect(result.merchant).toBe("Warung Sari");
    expect(result.subtotal).toBe(120000);
    expect(result.globalDiscount).toBe(20000);
    expect(result.totalPaid).toBe(110000);
    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 55000 },
      { personName: "Me", totalDue: 55000 },
    ]);
  });

  test("exports text that can be imported again", () => {
    const text = formatShareDetailsText({
      currency: "USD",
      items: [],
      memberTotals: [
        { personName: "Alice", totalDue: 12.5 },
        { personName: "Me", totalDue: 7.5 },
      ],
      merchant: "Cafe",
      receipts: [],
      totalPaid: 20,
    });
    const result = parseShareDetailsText(text);

    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 12.5 },
      { personName: "Me", totalDue: 7.5 },
    ]);
    expect(result.totalPaid).toBe(20);
  });

  test("re-parses totals from a bill carrying item details", () => {
    const text = formatShareDetailsText({
      currency: "USD",
      globalDiscount: 5,
      items: [
        {
          assignments: [
            { finalShare: 10, mode: "equal", personName: "Alice", value: 0 },
            { finalShare: 5, mode: "share", personName: "Me", value: 1 },
          ],
          grossLineTotal: 15,
          id: "item_1",
          lineDiscount: 0,
          name: "Latte",
          quantity: 1,
        },
      ],
      memberTotals: [
        { personName: "Alice", totalDue: 15 },
        { personName: "Me", totalDue: 5 },
      ],
      merchant: "Cafe",
      receipts: [],
      subtotal: 25,
      totalPaid: 20,
    });
    const result = parseShareDetailsText(text);

    expect(result.merchant).toBe("Cafe");
    expect(result.subtotal).toBe(25);
    expect(result.globalDiscount).toBe(5);
    expect(result.totalPaid).toBe(20);
    // The detail lines name members too; they must not leak in as extra totals.
    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 15 },
      { personName: "Me", totalDue: 5 },
    ]);
    // Item details are exported for humans but intentionally dropped on import —
    // member totals are the source of truth.
    expect(result.items).toEqual([]);
  });
});
