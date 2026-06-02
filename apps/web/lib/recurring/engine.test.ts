import { describe, expect, test } from "bun:test";

import {
  generateRecurringOccurrences,
  summarizeSubscriptionMonth,
} from "./engine";
import type {
  RecurringOccurrenceRecord,
  RecurringRule,
} from "@/lib/finance/types";

function rule(input: Partial<RecurringRule> = {}): RecurringRule {
  return {
    amount: 10,
    archived: false,
    cadence: "monthly",
    createdAt: "2026-01-01T00:00:00.000Z",
    currency: "USD",
    id: "rule-1",
    interval: 1,
    notes: "",
    sourceId: "source-1",
    startDate: "2026-01-01",
    subscription: false,
    tags: [],
    title: "Subscription",
    transactionType: "expense",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...input,
  };
}

function record(
  input: Partial<RecurringOccurrenceRecord>,
): RecurringOccurrenceRecord {
  return {
    createdAt: "2026-01-01T00:00:00.000Z",
    id: "occ-1",
    occurrenceDate: "2026-01-01",
    ruleId: "rule-1",
    status: "paid",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...input,
  };
}

describe("generateRecurringOccurrences", () => {
  test("generates weekly occurrences on the chosen weekday", () => {
    const result = generateRecurringOccurrences({
      fromDate: "2026-06-01",
      records: [],
      rules: [rule({ cadence: "weekly", dayOfWeek: 5, startDate: "2026-06-01" })],
      toDate: "2026-06-15",
    });

    expect(result.map((occurrence) => occurrence.occurrenceDate)).toEqual([
      "2026-06-05",
      "2026-06-12",
    ]);
  });

  test("clamps monthly occurrences to the end of short months", () => {
    const result = generateRecurringOccurrences({
      fromDate: "2026-01-01",
      records: [],
      rules: [rule({ dayOfMonth: 31, startDate: "2026-01-31" })],
      toDate: "2026-03-31",
    });

    expect(result.map((occurrence) => occurrence.occurrenceDate)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
    ]);
  });

  test("supports custom day cadence", () => {
    const result = generateRecurringOccurrences({
      fromDate: "2026-06-01",
      records: [],
      rules: [
        rule({
          cadence: "custom",
          customIntervalDays: 10,
          startDate: "2026-06-01",
        }),
      ],
      toDate: "2026-06-25",
    });

    expect(result.map((occurrence) => occurrence.occurrenceDate)).toEqual([
      "2026-06-01",
      "2026-06-11",
      "2026-06-21",
    ]);
  });

  test("joins paid and skipped occurrence records", () => {
    const result = generateRecurringOccurrences({
      fromDate: "2026-06-01",
      records: [
        record({
          occurrenceDate: "2026-06-01",
          status: "paid",
          transactionId: "txn-1",
        }),
        record({
          id: "occ-2",
          occurrenceDate: "2026-07-01",
          status: "skipped",
        }),
      ],
      rules: [rule({ startDate: "2026-06-01" })],
      toDate: "2026-07-31",
    });

    expect(
      result.map((occurrence) => ({
        date: occurrence.occurrenceDate,
        status: occurrence.status,
        transactionId: occurrence.transactionId,
      })),
    ).toEqual([
      { date: "2026-06-01", status: "paid", transactionId: "txn-1" },
      { date: "2026-07-01", status: "skipped", transactionId: undefined },
    ]);
  });
});

describe("summarizeSubscriptionMonth", () => {
  test("totals active expense subscriptions in the selected currency", () => {
    const result = summarizeSubscriptionMonth({
      currency: "USD",
      month: new Date("2026-06-15"),
      records: [
        record({
          id: "occ-1",
          occurrenceDate: "2026-06-20",
          ruleId: "rule-2",
          status: "skipped",
        }),
      ],
      rules: [
        rule({
          amount: 12,
          id: "rule-1",
          startDate: "2026-06-01",
          subscription: true,
        }),
        rule({
          amount: 30,
          id: "rule-2",
          startDate: "2026-06-20",
          subscription: true,
        }),
        rule({
          amount: 5,
          currency: "EUR",
          id: "rule-3",
          startDate: "2026-06-01",
          subscription: true,
        }),
      ],
    });

    expect(result).toEqual({ count: 1, total: 12 });
  });
});
