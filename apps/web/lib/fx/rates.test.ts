import { describe, expect, test } from "bun:test";

import type { FxRate, Source, Transaction } from "@/lib/finance/types";
import {
  convertAmount,
  fetchFxRate,
  getFxRateId,
  getFxRateLookup,
  roundCurrencyAmount,
} from "./rates";
import {
  summarizeCategorySpendInCurrency,
  summarizeFlowSeriesInCurrency,
  summarizePeriodInCurrency,
  summarizeRangeInCurrency,
  summarizeSourceBalancesInCurrency,
} from "./summary";

function rate(input: Partial<FxRate> = {}): FxRate {
  return {
    baseCurrency: "EUR",
    createdAt: "2026-06-01T00:00:00.000Z",
    expiresAt: "2026-06-03T00:00:00.000Z",
    fetchedAt: "2026-06-01T00:00:00.000Z",
    id: "EUR_USD",
    provider: "frankfurter",
    providerDate: "2026-06-01",
    quoteCurrency: "USD",
    rate: 1.2,
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...input,
  };
}

function source(input: Partial<Source> = {}): Source {
  return {
    archived: false,
    color: "#0f766e",
    createdAt: "2026-06-01T00:00:00.000Z",
    creditLimit: null,
    currency: "EUR",
    icon: "wallet",
    id: "source-1",
    name: "Wallet",
    notes: "",
    openingBalance: 0,
    type: "cash",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...input,
  };
}

function transaction(input: Partial<Transaction> = {}): Transaction {
  return {
    amount: 10,
    createdAt: "2026-06-01T00:00:00.000Z",
    currency: "EUR",
    date: "2026-06-02",
    id: "txn-1",
    photos: [],
    sourceId: "source-1",
    tags: [],
    title: "Lunch",
    type: "expense",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...input,
  };
}

describe("FX rates", () => {
  test("finds fresh and stale cached rates", () => {
    expect(
      getFxRateLookup({
        baseCurrency: "eur",
        quoteCurrency: "usd",
        rates: [rate()],
        now: new Date("2026-06-02T00:00:00.000Z"),
      })?.status,
    ).toBe("fresh");

    expect(
      getFxRateLookup({
        baseCurrency: "EUR",
        quoteCurrency: "USD",
        rates: [rate()],
        now: new Date("2026-06-04T00:00:00.000Z"),
      })?.status,
    ).toBe("stale");
  });

  test("converts with cached rates and rounds currency amounts", () => {
    const converted = convertAmount({
      amount: 12.34,
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      rates: [rate({ rate: 1.5 })],
    });

    expect(converted?.amount).toBe(18.509999999999998);
    expect(roundCurrencyAmount(converted?.amount ?? 0, "USD")).toBe(18.51);
    expect(roundCurrencyAmount(123.5, "JPY")).toBe(124);
  });

  test("builds a Frankfurter cache record from the pair endpoint", async () => {
    const result = await fetchFxRate(
      {
        baseCurrency: "eur",
        quoteCurrency: "usd",
      },
      {
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              base: "EUR",
              date: "2026-06-01",
              quote: "USD",
              rate: 1.23,
            }),
            { status: 200 },
          ),
        now: new Date("2026-06-02T00:00:00.000Z"),
      },
    );

    expect(result).toEqual({
      baseCurrency: "EUR",
      createdAt: "2026-06-02T00:00:00.000Z",
      expiresAt: "2026-06-03T00:00:00.000Z",
      fetchedAt: "2026-06-02T00:00:00.000Z",
      id: getFxRateId("EUR", "USD"),
      provider: "frankfurter",
      providerDate: "2026-06-01",
      quoteCurrency: "USD",
      rate: 1.23,
      updatedAt: "2026-06-02T00:00:00.000Z",
    });
  });
});

describe("FX summaries", () => {
  test("converts monthly reports into the target currency", () => {
    const summary = summarizePeriodInCurrency({
      fxRates: [rate({ rate: 1.1 })],
      month: new Date("2026-06-10"),
      sources: [source()],
      targetCurrency: "USD",
      transactions: [
        transaction({ amount: 10, type: "expense" }),
        transaction({ amount: 4, id: "txn-2", type: "refund" }),
        transaction({ amount: 2, id: "txn-3", type: "income" }),
      ],
    });

    // Refund is contra-expense: expense 11 - 4.4 = 6.6; income 2.2; net -4.4.
    expect(roundCurrencyAmount(summary.expense, "USD")).toBe(6.6);
    expect(roundCurrencyAmount(summary.income, "USD")).toBe(2.2);
    expect(roundCurrencyAmount(summary.net, "USD")).toBe(-4.4);
    expect(summary.skipped).toBe(0);
  });

  test("reports missing rates instead of inventing conversions", () => {
    const summary = summarizePeriodInCurrency({
      fxRates: [],
      month: new Date("2026-06-10"),
      sources: [source()],
      targetCurrency: "USD",
      transactions: [transaction()],
    });

    expect(summary.skipped).toBe(1);
    expect(summary.missingPairs).toEqual([
      { baseCurrency: "EUR", id: "EUR_USD", quoteCurrency: "USD" },
    ]);
  });

  test("converts source balances", () => {
    const summary = summarizeSourceBalancesInCurrency({
      fxRates: [rate({ rate: 1.2 })],
      sources: [source({ openingBalance: 100 })],
      targetCurrency: "USD",
      transactions: [transaction({ amount: 10, type: "expense" })],
    });

    expect(summary.total).toBe(108);
    expect(summary.convertedSources[0]?.nativeBalance).toBe(90);
    expect(summary.convertedSources[0]?.convertedBalance).toBe(108);
  });
});

describe("report aggregations", () => {
  const base = {
    fromKey: "2026-06-01",
    fxRates: [] as FxRate[],
    sources: [source()],
    targetCurrency: "EUR",
    toKey: "2026-06-30",
  };

  test("summarizeCategorySpendInCurrency nets refunds and ranks categories", () => {
    const result = summarizeCategorySpendInCurrency({
      ...base,
      transactions: [
        transaction({ amount: 100, categoryId: "food", date: "2026-06-05", id: "1", type: "expense" }),
        transaction({ amount: 40, categoryId: "food", date: "2026-06-20", id: "2", type: "expense" }),
        transaction({ amount: 10, categoryId: "food", date: "2026-06-22", id: "3", type: "refund" }),
        transaction({ amount: 60, categoryId: "transport", date: "2026-06-10", id: "4", type: "expense" }),
        transaction({ amount: 25, date: "2026-06-12", id: "5", type: "expense" }),
        transaction({ amount: 500, date: "2026-06-01", id: "6", type: "income" }),
        transaction({ amount: 999, categoryId: "food", date: "2026-05-30", id: "7", type: "expense" }),
      ],
    });

    expect(result.total).toBe(215);
    expect(result.categories).toEqual([
      { amount: 130, categoryId: "food" },
      { amount: 60, categoryId: "transport" },
      { amount: 25, categoryId: undefined },
    ]);
  });

  test("summarizeFlowSeriesInCurrency buckets income/expense per day", () => {
    const result = summarizeFlowSeriesInCurrency({
      ...base,
      fromKey: "2026-06-01",
      toKey: "2026-06-03",
      transactions: [
        transaction({ amount: 100, date: "2026-06-01", id: "1", type: "expense" }),
        transaction({ amount: 10, date: "2026-06-01", id: "2", type: "refund" }),
        transaction({ amount: 500, date: "2026-06-02", id: "3", type: "income" }),
        transaction({ amount: 30, date: "2026-06-03", id: "4", type: "expense" }),
      ],
    });

    expect(result.points).toEqual([
      { dateKey: "2026-06-01", expense: 90, income: 0 },
      { dateKey: "2026-06-02", expense: 0, income: 500 },
      { dateKey: "2026-06-03", expense: 30, income: 0 },
    ]);
  });

  test("summarizeRangeInCurrency excludes out-of-range transactions", () => {
    const result = summarizeRangeInCurrency({
      ...base,
      fromKey: "2026-06-01",
      toKey: "2026-06-15",
      transactions: [
        transaction({ amount: 100, date: "2026-06-05", id: "1", type: "expense" }),
        transaction({ amount: 200, date: "2026-06-10", id: "2", type: "income" }),
        transaction({ amount: 50, date: "2026-06-20", id: "3", type: "expense" }),
      ],
    });

    expect(result.income).toBe(200);
    expect(result.expense).toBe(100);
    expect(result.net).toBe(100);
    expect(result.skipped).toBe(0);
  });
});
