import { describe, expect, test } from "bun:test";

import { computeCoverSplit, summarizeCoverDebts } from "./math";

describe("computeCoverSplit", () => {
  test("splits equally with rounding", () => {
    const result = computeCoverSplit({
      currency: "USD",
      mode: "equal",
      participants: [
        { personName: "Me", isMe: true, value: 1 },
        { personName: "Alice", value: 1 },
        { personName: "Ben", value: 1 },
      ],
      totalAmount: 10,
    });

    expect(result.totalAssigned).toBe(10);
    expect(result.participants).toEqual([
      {
        isMe: true,
        personId: undefined,
        personName: "Me",
        shareAmount: 3.34,
        splitMode: "equal",
        splitValue: 1,
      },
      {
        isMe: false,
        personId: undefined,
        personName: "Alice",
        shareAmount: 3.33,
        splitMode: "equal",
        splitValue: 1,
      },
      {
        isMe: false,
        personId: undefined,
        personName: "Ben",
        shareAmount: 3.33,
        splitMode: "equal",
        splitValue: 1,
      },
    ]);
  });

  test("keeps amount split imbalance visible", () => {
    const result = computeCoverSplit({
      currency: "USD",
      mode: "amount",
      participants: [
        { personName: "Alice", value: 30 },
        { personName: "Ben", value: 20 },
      ],
      totalAmount: 60,
    });

    expect(result.totalAssigned).toBe(50);
    expect(result.imbalance).toBe(10);
  });

  test("allocates percent and share splits proportionally", () => {
    const percent = computeCoverSplit({
      currency: "USD",
      mode: "percent",
      participants: [
        { personName: "Alice", value: 25 },
        { personName: "Me", isMe: true, value: 75 },
      ],
      totalAmount: 80,
    });
    const shares = computeCoverSplit({
      currency: "USD",
      mode: "shares",
      participants: [
        { personName: "Alice", value: 1 },
        { personName: "Me", isMe: true, value: 3 },
      ],
      totalAmount: 80,
    });

    expect(percent.participants.map((participant) => participant.shareAmount)).toEqual([
      20,
      60,
    ]);
    expect(shares.participants.map((participant) => participant.shareAmount)).toEqual([
      20,
      60,
    ]);
  });

  test("rounds 0-decimal currencies to whole units", () => {
    const result = computeCoverSplit({
      currency: "IDR",
      mode: "equal",
      participants: [
        { personName: "Me", isMe: true, value: 1 },
        { personName: "Alice", value: 1 },
        { personName: "Ben", value: 1 },
      ],
      totalAmount: 100_000,
    });

    expect(result.participants.map((participant) => participant.shareAmount)).toEqual([
      33_334, 33_333, 33_333,
    ]);
    expect(result.totalAssigned).toBe(100_000);
    expect(result.imbalance).toBe(0);
  });
});

describe("summarizeCoverDebts", () => {
  test("groups open debt by person and counts overdue covers", () => {
    const result = summarizeCoverDebts({
      covers: [
        {
          currency: "USD",
          date: "2026-05-20",
          id: "cover-1",
          reminderDays: 7,
          title: "Dinner",
        },
        {
          currency: "USD",
          date: "2026-06-01",
          id: "cover-2",
          reminderDays: 7,
          title: "Taxi",
        },
      ],
      participants: [
        {
          coverExpenseId: "cover-1",
          id: "part-1",
          isMe: false,
          personName: "Alice",
          shareAmount: 30,
        },
        {
          coverExpenseId: "cover-2",
          id: "part-2",
          isMe: false,
          personName: "Alice",
          shareAmount: 20,
        },
        {
          coverExpenseId: "cover-1",
          id: "part-3",
          isMe: true,
          personName: "Me",
          shareAmount: 50,
        },
      ],
      settlements: [{ amount: 10, participantId: "part-1" }],
      today: new Date("2026-06-02"),
    });

    expect(result).toEqual([
      {
        currency: "USD",
        oldestOpenDate: "2026-05-20",
        overdueCount: 1,
        personName: "Alice",
        totalOwed: 40,
      },
    ]);
  });
});
