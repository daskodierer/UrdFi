import {
  computeSourceBalance,
  isCoverSettlement,
} from "@/lib/finance/balances";
import { isSameCalendarMonth } from "@/lib/finance/dates";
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

export function summarizePeriodInCurrency(input: {
  fxRates: FxRate[];
  month: Date;
  now?: Date;
  sources: Source[];
  targetCurrency: string;
  transactions: Transaction[];
}) {
  const missingPairs: MissingFxPair[] = [];
  const staleRateUses = { count: 0 };
  const summary = input.transactions.reduce(
    (current, transaction) => {
      if (
        !isSameCalendarMonth(transaction.date, input.month) ||
        transaction.type === "transfer"
      ) {
        return current;
      }

      if (
        transaction.type !== "expense" &&
        transaction.type !== "income" &&
        transaction.type !== "refund"
      ) {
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
        return {
          ...current,
          skipped: current.skipped + 1,
        };
      }

      if (transaction.type === "expense") {
        return {
          ...current,
          expense: current.expense + converted.amount,
        };
      }

      // Refunds and cover settlements are contra-expense, not income, so they
      // don't inflate gross income (or double-count fronted money). See
      // isCoverSettlement / summarizePeriod.
      if (transaction.type === "refund" || isCoverSettlement(transaction)) {
        return {
          ...current,
          expense: current.expense - converted.amount,
        };
      }

      return {
        ...current,
        income: current.income + converted.amount,
      };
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
