import {
  computeSourceBalance,
  isCoverSettlement,
} from "@/lib/finance/balances";
import { parseLocalDate, toDateKey } from "@/lib/finance/dates";
import type { FxRate, Source, Transaction } from "@/lib/finance/types";
import { convertAmount, getFxRateId, type FxRateLookup } from "@/lib/fx/rates";

export type MissingFxPair = {
  baseCurrency: string;
  id: string;
  quoteCurrency: string;
};

export type ConvertedAmount = {
  amount: number;
  baseCurrency: string;
  lookup: FxRateLookup;
  quoteCurrency: string;
};

function getTransactionCurrency(transaction: Transaction, sources: Source[]) {
  const source = sources.find((item) => item.id === transaction.sourceId);

  return transaction.currency || source?.currency || "";
}

function addMissingPair(
  pairs: MissingFxPair[],
  baseCurrency: string,
  quoteCurrency: string,
) {
  const id = getFxRateId(baseCurrency, quoteCurrency);

  if (pairs.some((pair) => pair.id === id)) {
    return;
  }

  pairs.push({
    baseCurrency,
    id,
    quoteCurrency,
  });
}

function convertWithTracking(input: {
  amount: number;
  baseCurrency: string;
  fxRates: FxRate[];
  missingPairs: MissingFxPair[];
  now?: Date;
  staleRateUses: { count: number };
  targetCurrency: string;
}): ConvertedAmount | undefined {
  const conversion = convertAmount({
    amount: input.amount,
    baseCurrency: input.baseCurrency,
    now: input.now,
    quoteCurrency: input.targetCurrency,
    rates: input.fxRates,
  });

  if (!conversion) {
    addMissingPair(
      input.missingPairs,
      input.baseCurrency,
      input.targetCurrency,
    );

    return undefined;
  }

  if (conversion.lookup.status === "stale") {
    input.staleRateUses.count += 1;
  }

  return {
    amount: conversion.amount,
    baseCurrency: input.baseCurrency,
    lookup: conversion.lookup,
    quoteCurrency: input.targetCurrency,
  };
}

type FlowKind = "income" | "expensePlus" | "expenseMinus" | "ignore";

// Classifies a transaction for income/expense reporting. Refunds and cover
// settlements are contra-expense (they reduce spend), not income — keeping
// gross income clean and avoiding the fronted-money double-count.
function flowKind(transaction: Transaction): FlowKind {
  if (transaction.type === "expense") {
    return "expensePlus";
  }

  if (transaction.type === "refund") {
    return "expenseMinus";
  }

  if (transaction.type === "income") {
    return isCoverSettlement(transaction) ? "expenseMinus" : "income";
  }

  return "ignore";
}

function inRange(dateValue: string, fromKey: string, toKey: string) {
  const key = dateValue.slice(0, 10);

  return key >= fromKey && key <= toKey;
}

function monthRangeKeys(month: Date) {
  const start = new Date(month.getFullYear(), month.getMonth(), 1);
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);

  return { fromKey: toDateKey(start), toKey: toDateKey(end) };
}

export function summarizeRangeInCurrency(input: {
  fromKey: string;
  fxRates: FxRate[];
  now?: Date;
  sources: Source[];
  targetCurrency: string;
  toKey: string;
  transactions: Transaction[];
}) {
  const missingPairs: MissingFxPair[] = [];
  const staleRateUses = { count: 0 };
  const summary = input.transactions.reduce(
    (current, transaction) => {
      if (!inRange(transaction.date, input.fromKey, input.toKey)) {
        return current;
      }

      const kind = flowKind(transaction);

      if (kind === "ignore") {
        return current;
      }

      const baseCurrency = getTransactionCurrency(transaction, input.sources);
      const converted = convertWithTracking({
        amount: transaction.amount,
        baseCurrency,
        fxRates: input.fxRates,
        missingPairs,
        now: input.now,
        staleRateUses,
        targetCurrency: input.targetCurrency,
      });

      if (!converted) {
        return { ...current, skipped: current.skipped + 1 };
      }

      if (kind === "income") {
        return { ...current, income: current.income + converted.amount };
      }

      if (kind === "expensePlus") {
        return { ...current, expense: current.expense + converted.amount };
      }

      return { ...current, expense: current.expense - converted.amount };
    },
    { expense: 0, income: 0, skipped: 0 },
  );

  return {
    ...summary,
    missingPairs,
    net: summary.income - summary.expense,
    staleRateUses: staleRateUses.count,
  };
}

export function summarizePeriodInCurrency(input: {
  fxRates: FxRate[];
  month: Date;
  now?: Date;
  sources: Source[];
  targetCurrency: string;
  transactions: Transaction[];
}) {
  const { fromKey, toKey } = monthRangeKeys(input.month);

  return summarizeRangeInCurrency({
    fromKey,
    fxRates: input.fxRates,
    now: input.now,
    sources: input.sources,
    targetCurrency: input.targetCurrency,
    toKey,
    transactions: input.transactions,
  });
}

export type CategorySpend = {
  amount: number;
  categoryId?: string;
};

export function summarizeCategorySpendInCurrency(input: {
  fromKey: string;
  fxRates: FxRate[];
  now?: Date;
  sources: Source[];
  targetCurrency: string;
  toKey: string;
  transactions: Transaction[];
}) {
  const missingPairs: MissingFxPair[] = [];
  const staleRateUses = { count: 0 };
  const byCategory = new Map<string, number>();

  for (const transaction of input.transactions) {
    if (!inRange(transaction.date, input.fromKey, input.toKey)) {
      continue;
    }

    const kind = flowKind(transaction);

    // Only spend counts toward category breakdown: expenses (+) net of refunds (-).
    if (kind !== "expensePlus" && kind !== "expenseMinus") {
      continue;
    }

    const baseCurrency = getTransactionCurrency(transaction, input.sources);
    const converted = convertWithTracking({
      amount: transaction.amount,
      baseCurrency,
      fxRates: input.fxRates,
      missingPairs,
      now: input.now,
      staleRateUses,
      targetCurrency: input.targetCurrency,
    });

    if (!converted) {
      continue;
    }

    const key = transaction.categoryId ?? "";
    const delta = kind === "expensePlus" ? converted.amount : -converted.amount;

    byCategory.set(key, (byCategory.get(key) ?? 0) + delta);
  }

  const categories: CategorySpend[] = Array.from(byCategory.entries())
    .map(([categoryId, amount]) => ({
      amount,
      categoryId: categoryId || undefined,
    }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return {
    categories,
    missingPairs,
    staleRateUses: staleRateUses.count,
    total: categories.reduce((sum, entry) => sum + entry.amount, 0),
  };
}

export type FlowPoint = {
  dateKey: string;
  expense: number;
  income: number;
};

export function summarizeFlowSeriesInCurrency(input: {
  fromKey: string;
  fxRates: FxRate[];
  now?: Date;
  sources: Source[];
  targetCurrency: string;
  toKey: string;
  transactions: Transaction[];
}) {
  const missingPairs: MissingFxPair[] = [];
  const staleRateUses = { count: 0 };
  const incomeByDay = new Map<string, number>();
  const expenseByDay = new Map<string, number>();

  for (const transaction of input.transactions) {
    if (!inRange(transaction.date, input.fromKey, input.toKey)) {
      continue;
    }

    const kind = flowKind(transaction);

    if (kind === "ignore") {
      continue;
    }

    const baseCurrency = getTransactionCurrency(transaction, input.sources);
    const converted = convertWithTracking({
      amount: transaction.amount,
      baseCurrency,
      fxRates: input.fxRates,
      missingPairs,
      now: input.now,
      staleRateUses,
      targetCurrency: input.targetCurrency,
    });

    if (!converted) {
      continue;
    }

    const dayKey = transaction.date.slice(0, 10);

    if (kind === "income") {
      incomeByDay.set(dayKey, (incomeByDay.get(dayKey) ?? 0) + converted.amount);
    } else {
      const delta = kind === "expensePlus" ? converted.amount : -converted.amount;

      expenseByDay.set(dayKey, (expenseByDay.get(dayKey) ?? 0) + delta);
    }
  }

  const points: FlowPoint[] = [];
  const end = parseLocalDate(input.toKey);
  let cursor = parseLocalDate(input.fromKey);
  // Cap at ~1 year of daily points so an oversized range can't hang render.
  let guard = 0;

  while (cursor.getTime() <= end.getTime() && guard < 366) {
    const dayKey = toDateKey(cursor);

    points.push({
      dateKey: dayKey,
      expense: Math.max(0, expenseByDay.get(dayKey) ?? 0),
      income: Math.max(0, incomeByDay.get(dayKey) ?? 0),
    });

    cursor = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate() + 1,
    );
    guard += 1;
  }

  return { missingPairs, points, staleRateUses: staleRateUses.count };
}

export function summarizeSourceBalancesInCurrency(input: {
  fxRates: FxRate[];
  now?: Date;
  sources: Source[];
  targetCurrency: string;
  transactions: Transaction[];
}) {
  const missingPairs: MissingFxPair[] = [];
  const staleRateUses = { count: 0 };
  const convertedSources = input.sources.map((source) => {
    const nativeBalance = computeSourceBalance(source, input.transactions);
    const converted = convertWithTracking({
      amount: nativeBalance,
      baseCurrency: source.currency,
      fxRates: input.fxRates,
      missingPairs,
      now: input.now,
      staleRateUses,
      targetCurrency: input.targetCurrency,
    });

    return {
      convertedBalance: converted?.amount,
      missingRate: !converted,
      nativeBalance,
      source,
    };
  });

  return {
    convertedSources,
    missingPairs,
    staleRateUses: staleRateUses.count,
    total: convertedSources.reduce(
      (sum, item) => sum + (item.convertedBalance ?? 0),
      0,
    ),
  };
}
