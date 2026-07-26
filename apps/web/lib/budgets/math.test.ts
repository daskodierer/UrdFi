import { describe, expect, test } from "bun:test";

import { computeBudgetPeriod } from "./math";
import type {
  Budget,
  CoverExpense,
  CoverParticipant,
  Transaction,
} from "@/lib/finance/types";

function budget(input: Partial<Budget> = {}): Budget {
  return {
    archived: false,
    coverMode: "full-paid",
    createdAt: "2026-06-01T00:00:00.000Z",
    currency: "USD",
    id: "budget-1",
    monthlyLimit: 100,
    name: "Monthly",
    scope: "total",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...input,
  };
}

function transaction(input: Partial<Transaction>): Transaction {
  return {
    amount: 0,
    createdAt: "2026-06-01T00:00:00.000Z",
    currency: "USD",
    date: "2026-06-01",
    id: "txn-1",
    photos: [],
    sourceId: "source-1",
    tags: [],
    title: "Transaction",
    type: "expense",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...input,
  };
}

// Months are built with the local Date constructor throughout: `new Date("2026-06-01")`
// parses as UTC midnight and lands on May 31 west of UTC, which would bound May.
describe("computeBudgetPeriod", () => {
  test("bounds the month from the local civil date", () => {
    const result = computeBudgetPeriod({
      budget: budget(),
      month: new Date(2026, 5, 1),
      today: new Date(2026, 5, 1),
      transactions: [
        transaction({ amount: 12, date: "2026-06-01", id: "txn-1" }),
      ],
    });

    expect(result.monthStart).toBe("2026-06-01");
    expect(result.monthEnd).toBe("2026-06-30");
    expect(result.spent).toBe(12);
  });

  test("summarizes expense spending in the selected calendar month", () => {
    const result = computeBudgetPeriod({
      budget: budget(),
      month: new Date(2026, 5, 10),
      today: new Date(2026, 5, 15),
      transactions: [
        transaction({ amount: 25, date: "2026-06-03", id: "txn-1" }),
        transaction({ amount: 10, date: "2026-05-31", id: "txn-2" }),
        transaction({ amount: 5, date: "2026-06-04", id: "txn-3", type: "income" }),
      ],
    });

    expect(result.spent).toBe(25);
    expect(result.remaining).toBe(75);
    expect(result.percentUsed).toBe(25);
    expect(result.daysRemaining).toBe(15);
  });

  test("subtracts refunds from spending", () => {
    const result = computeBudgetPeriod({
      budget: budget(),
      month: new Date(2026, 5, 1),
      today: new Date(2026, 5, 2),
      transactions: [
        transaction({ amount: 40, id: "txn-1" }),
        transaction({ amount: 15, id: "txn-2", type: "refund" }),
      ],
    });

    expect(result.spent).toBe(25);
    expect(result.remaining).toBe(75);
  });

  test("can limit spending to a source", () => {
    const result = computeBudgetPeriod({
      budget: budget({ scope: "source", sourceId: "source-2" }),
      month: new Date(2026, 5, 1),
      transactions: [
        transaction({ amount: 40, id: "txn-1", sourceId: "source-1" }),
        transaction({ amount: 30, id: "txn-2", sourceId: "source-2" }),
      ],
    });

    expect(result.spent).toBe(30);
  });

  test("rounds 0-decimal currencies to whole units", () => {
    const result = computeBudgetPeriod({
      budget: budget({ currency: "IDR", monthlyLimit: 100_000 }),
      month: new Date(2026, 5, 1),
      today: new Date(2026, 5, 2),
      transactions: [
        transaction({
          amount: 33_333.33,
          currency: "IDR",
          date: "2026-06-01",
          id: "txn-1",
        }),
      ],
    });

    expect(result.spent).toBe(33_333);
    expect(result.limit).toBe(100_000);
    expect(result.remaining).toBe(66_667);
  });

  test("can count only my Cover share", () => {
    const coverExpenses: CoverExpense[] = [
      {
        createdAt: "2026-06-01T00:00:00.000Z",
        currency: "USD",
        date: "2026-06-01",
        id: "cover-1",
        reminderDays: 7,
        title: "Dinner",
        totalAmount: 90,
        transactionId: "txn-1",
        updatedAt: "2026-06-01T00:00:00.000Z",
      },
    ];
    const coverParticipants: CoverParticipant[] = [
      {
        coverExpenseId: "cover-1",
        createdAt: "2026-06-01T00:00:00.000Z",
        id: "part-1",
        isMe: true,
        personName: "Me",
        shareAmount: 30,
        splitMode: "equal",
        splitValue: 1,
        updatedAt: "2026-06-01T00:00:00.000Z",
      },
    ];

    const result = computeBudgetPeriod({
      budget: budget({ coverMode: "my-share" }),
      coverExpenses,
      coverParticipants,
      month: new Date(2026, 5, 1),
      transactions: [transaction({ amount: 90, id: "txn-1" })],
    });

    expect(result.spent).toBe(30);
    expect(result.remaining).toBe(70);
  });
});
