import { describe, expect, test } from "bun:test";

import { isCoverSettlement, summarizePeriod } from "./balances";
import type { Transaction, TransactionType } from "./types";

function txn(input: {
  amount: number;
  date: string;
  id?: string;
  tags?: string[];
  type: TransactionType;
}): Transaction {
  return {
    amount: input.amount,
    createdAt: "2026-06-01T00:00:00.000Z",
    currency: "USD",
    date: input.date,
    id: input.id ?? "t",
    photos: [],
    sourceId: "s1",
    tags: input.tags ?? [],
    title: "x",
    type: input.type,
    updatedAt: "2026-06-01T00:00:00.000Z",
  };
}

describe("isCoverSettlement", () => {
  test("true only for income tagged cover + settlement", () => {
    expect(
      isCoverSettlement(
        txn({ amount: 70, date: "2026-06-12", type: "income", tags: ["cover", "settlement"] }),
      ),
    ).toBe(true);
    expect(
      isCoverSettlement(txn({ amount: 200, date: "2026-06-05", type: "income" })),
    ).toBe(false);
    expect(
      isCoverSettlement(
        txn({ amount: 100, date: "2026-06-10", type: "expense", tags: ["cover", "settlement"] }),
      ),
    ).toBe(false);
  });
});

describe("summarizePeriod", () => {
  test("treats refunds and cover settlements as contra-expense, not income", () => {
    const month = new Date(2026, 5, 15);
    const transactions = [
      txn({ amount: 100, date: "2026-06-10", id: "a", type: "expense" }),
      txn({ amount: 30, date: "2026-06-01", id: "b", type: "expense" }), // month boundary
      txn({ amount: 200, date: "2026-06-05", id: "c", type: "income" }),
      txn({
        amount: 70,
        date: "2026-06-12",
        id: "d",
        tags: ["cover", "settlement"],
        type: "income",
      }),
      txn({ amount: 20, date: "2026-06-08", id: "e", type: "refund" }),
      txn({ amount: 999, date: "2026-05-31", id: "f", type: "expense" }), // other month
      txn({ amount: 500, date: "2026-06-09", id: "g", type: "transfer" }), // ignored
    ];

    const summary = summarizePeriod(transactions, month);

    // expense = 100 + 30 - 70 (settlement) - 20 (refund) = 40
    expect(summary.expense).toBe(40);
    expect(summary.income).toBe(200);
    expect(summary.net).toBe(160);
  });
});
