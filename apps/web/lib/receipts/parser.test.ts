import { describe, expect, test } from "bun:test";

import { normalizeModelReceiptOutput } from "./parser";

describe("normalizeModelReceiptOutput", () => {
  test("normalizes model output and computes split totals", () => {
    const result = normalizeModelReceiptOutput({
      currency: "USD",
      globalDiscount: "2",
      items: [
        {
          assignments: [
            { mode: "equal", personName: "Alice", value: 1 },
            { mode: "equal", personName: "Me", value: 1 },
          ],
          grossLineTotal: "12",
          lineDiscount: "0",
          name: "Noodles",
          quantity: "1",
        },
      ],
      merchant: "Night Market",
      receipts: [
        {
          grandTotal: "12",
          merchant: "Night Market",
          tag: "R1",
        },
      ],
      serviceCharge: "1",
      tax: "1",
    });

    expect(result.merchant).toBe("Night Market");
    expect(result.receipts).toEqual([
      {
        date: undefined,
        grandTotal: 12,
        merchant: "Night Market",
        tag: "R1",
        time: undefined,
      },
    ]);
    expect(result.totalPaid).toBe(12);
    expect(result.memberTotals).toEqual([
      { personName: "Alice", totalDue: 6 },
      { personName: "Me", totalDue: 6 },
    ]);
  });

  test("treats a null subtotal as not printed, not as zero", () => {
    const result = normalizeModelReceiptOutput({
      currency: "USD",
      items: [
        {
          assignments: [{ mode: "equal", personName: "Me", value: 1 }],
          grossLineTotal: 100,
          name: "Dinner",
        },
      ],
      subtotal: null,
      tax: 10,
    });

    expect(result.subtotal).toBe(undefined);
    expect(result.totalPaid).toBe(110);
  });
});
