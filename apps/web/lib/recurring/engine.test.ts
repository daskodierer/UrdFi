import { describe, expect, test } from "bun:test";

import {
  generateRecurringOccurrences,
  setSourceRulesArchived,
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

  test("keeps listing a long-lived daily rule in a recent window", () => {
    const result = generateRecurringOccurrences({
      fromDate: "2026-07-01",
      records: [],
      rules: [rule({ cadence: "daily", interval: 1, startDate: "2023-01-01" })],
      toDate: "2026-08-15",
    });

    expect(result.length).toBe(46);
    expect(result[0]?.occurrenceDate).toBe("2026-07-01");
    expect(result.at(-1)?.occurrenceDate).toBe("2026-08-15");
  });

  test("keeps the cadence phase when skipping ahead to the window", () => {
    const [custom, weekly, monthly] = [
      rule({
        cadence: "custom",
        customIntervalDays: 3,
        id: "rule-custom",
        startDate: "2023-01-01",
      }),
      rule({
        cadence: "weekly",
        dayOfWeek: 5,
        id: "rule-weekly",
        interval: 2,
        startDate: "2019-01-01",
      }),
      rule({
        dayOfMonth: 31,
        id: "rule-monthly",
        interval: 2,
        startDate: "2019-01-31",
      }),
    ];

    expect(
      generateRecurringOccurrences({
        fromDate: "2026-07-01",
        records: [],
        rules: [custom],
        toDate: "2026-07-10",
      }).map((occurrence) => occurrence.occurrenceDate),
    ).toEqual(["2026-07-02", "2026-07-05", "2026-07-08"]);

    expect(
      generateRecurringOccurrences({
        fromDate: "2026-07-01",
        records: [],
        rules: [weekly],
        toDate: "2026-07-31",
      }).map((occurrence) => occurrence.occurrenceDate),
    ).toEqual(["2026-07-10", "2026-07-24"]);

    expect(
      generateRecurringOccurrences({
        fromDate: "2026-07-01",
        records: [],
        rules: [monthly],
        toDate: "2026-12-31",
      }).map((occurrence) => occurrence.occurrenceDate),
    ).toEqual(["2026-07-31", "2026-09-30", "2026-11-30"]);
  });

  test("keeps listing a long-lived yearly rule", () => {
    const result = generateRecurringOccurrences({
      fromDate: "2026-01-01",
      records: [],
      rules: [
        rule({
          cadence: "yearly",
          dayOfMonth: 29,
          monthOfYear: 2,
          startDate: "1996-02-29",
        }),
      ],
      toDate: "2026-12-31",
    });

    expect(result.map((occurrence) => occurrence.occurrenceDate)).toEqual([
      "2026-02-28",
    ]);
  });

  test("only snaps a yearly rule to its month after the first occurrence", () => {
    const result = generateRecurringOccurrences({
      fromDate: "2026-05-01",
      records: [],
      rules: [
        rule({ cadence: "yearly", monthOfYear: 7, startDate: "2026-04-19" }),
      ],
      toDate: "2027-12-31",
    });

    expect(result.map((occurrence) => occurrence.occurrenceDate)).toEqual([
      "2027-07-19",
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

describe("setSourceRulesArchived", () => {
  test("archives only the live rules of the archived source", () => {
    const changed = setSourceRulesArchived({
      archived: true,
      rules: [
        rule({ id: "rule-1", sourceId: "wallet" }),
        rule({ archived: true, id: "rule-2", sourceId: "wallet" }),
        rule({ id: "rule-3", sourceId: "bank" }),
      ],
      sourceId: "wallet",
      timestamp: "2026-07-01T10:00:00.000Z",
    });

    expect(changed).toEqual([
      rule({
        archived: true,
        id: "rule-1",
        sourceId: "wallet",
        updatedAt: "2026-07-01T10:00:00.000Z",
      }),
    ]);
  });

  test("archived rules stop generating occurrences after the cascade", () => {
    const rules = [rule({ id: "rule-1", startDate: "2026-06-01" })];
    const changed = setSourceRulesArchived({
      archived: true,
      rules,
      sourceId: "source-1",
      timestamp: "2026-06-10T00:00:00.000Z",
    });

    // The regression: before the cascade these rules stayed live and kept
    // offering "Paid" under Upcoming, booking money into a hidden balance.
    expect(
      generateRecurringOccurrences({
        fromDate: "2026-06-01",
        records: [],
        rules: changed,
        toDate: "2026-12-31",
      }),
    ).toEqual([]);
    expect(
      generateRecurringOccurrences({
        fromDate: "2026-06-01",
        records: [],
        rules,
        toDate: "2026-12-31",
      }).length > 0,
    ).toBe(true);
  });

  test("restoring a source unarchives its rules again", () => {
    const changed = setSourceRulesArchived({
      archived: false,
      rules: [
        rule({ archived: true, id: "rule-1", sourceId: "wallet" }),
        rule({ archived: true, id: "rule-2", sourceId: "bank" }),
      ],
      sourceId: "wallet",
      timestamp: "2026-07-02T10:00:00.000Z",
    });

    expect(changed.map((entry) => entry.id)).toEqual(["rule-1"]);
    expect(changed[0]?.archived).toBe(false);
  });

  test("returns nothing when no rule's archived state would change", () => {
    expect(
      setSourceRulesArchived({
        archived: true,
        rules: [
          rule({ archived: true, id: "rule-1", sourceId: "wallet" }),
          rule({ id: "rule-2", sourceId: "bank" }),
        ],
        sourceId: "wallet",
        timestamp: "2026-07-03T10:00:00.000Z",
      }),
    ).toEqual([]);
  });

  test("does not mutate the rules it is given", () => {
    const original = rule({ id: "rule-1", sourceId: "wallet" });
    const changed = setSourceRulesArchived({
      archived: true,
      rules: [original],
      sourceId: "wallet",
      timestamp: "2026-07-04T10:00:00.000Z",
    });

    expect(original.archived).toBe(false);
    expect(original.updatedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(changed[0] === original).toBe(false);
  });
});
