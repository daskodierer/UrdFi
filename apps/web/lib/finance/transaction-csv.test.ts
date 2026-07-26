import { describe, expect, test } from "bun:test";

import {
  buildTransactionsFromCsv,
  guessTransactionCsvMapping,
  parseCsv,
  serializeTransactionsCsv,
} from "@/lib/finance/transaction-csv";
import type { Category, Source, Transaction } from "@/lib/finance/types";

const source: Source = {
  archived: false,
  color: "#0f766e",
  createdAt: "2026-06-03T00:00:00.000Z",
  creditLimit: null,
  currency: "USD",
  icon: "wallet",
  id: "src_1",
  name: "Wallet",
  notes: "",
  openingBalance: 0,
  type: "cash",
  updatedAt: "2026-06-03T00:00:00.000Z",
};

const category: Category = {
  archived: false,
  color: "#0f766e",
  createdAt: "2026-06-03T00:00:00.000Z",
  icon: "utensils",
  id: "cat_1",
  name: "Food",
  updatedAt: "2026-06-03T00:00:00.000Z",
};

describe("transaction CSV", () => {
  test("serializes transactions with escaped cells", () => {
    const transaction: Transaction = {
      amount: 12.5,
      categoryId: "cat_1",
      createdAt: "2026-06-03T00:00:00.000Z",
      currency: "USD",
      date: "2026-06-03",
      id: "tx_1",
      notes: "shared, lunch",
      photos: [],
      sourceId: "src_1",
      tags: ["work", "food"],
      title: "Cafe, table 4",
      type: "expense",
      updatedAt: "2026-06-03T00:00:00.000Z",
    };

    const csv = serializeTransactionsCsv({
      categories: [category],
      sources: [source],
      transactions: [transaction],
    });

    expect(csv.includes('"Cafe, table 4"')).toBe(true);
    expect(csv.includes('"shared, lunch"')).toBe(true);
  });

  test("parses quoted CSV and guesses common headers", () => {
    const parsed = parseCsv(
      'Transaction Date,Description,Amount,Account,Category\n2026-06-03,"Cafe, table 4",12.50,Wallet,Food',
    );
    const mapping = guessTransactionCsvMapping(parsed.headers);

    expect(mapping.date).toBe(0);
    expect(mapping.title).toBe(1);
    expect(mapping.amount).toBe(2);
    expect(mapping.source).toBe(3);
    expect(mapping.category).toBe(4);
  });

  test("builds transaction inputs from mapped rows", () => {
    const parsed = parseCsv(
      "Date,Title,Amount,Source,Category,Tags\n2026-06-03,Lunch,12.50,Wallet,Food,work; food",
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source],
    });

    expect(result.errors.length).toBe(0);
    expect(result.inputs[0]).toEqual({
      amount: 12.5,
      categoryId: "cat_1",
      currency: "USD",
      date: "2026-06-03",
      destinationAmount: undefined,
      destinationSourceId: undefined,
      notes: "",
      photos: [],
      sourceId: "src_1",
      tags: ["work", "food"],
      title: "Lunch",
      type: "expense",
    });
  });

  test("reads locale-formatted and accounting amounts", () => {
    const parsed = parseCsv(
      'Date,Title,Amount\n2026-06-03,Lunch,"12,50"\n2026-06-04,Refund,"(50.00)"',
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source],
    });

    expect(result.errors.length).toBe(0);
    expect(result.inputs[0].amount).toBe(12.5);
    expect(result.inputs[1].amount).toBe(-50);
  });

  test("rejects non-ISO or impossible dates", () => {
    const parsed = parseCsv(
      "Date,Title,Amount\n07/20/2026,Lunch,12.50\n2026-13-40,Dinner,10.00",
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source],
    });

    expect(result.inputs.length).toBe(0);
    expect(result.errors).toEqual([
      'Row 2: date "07/20/2026" must be a valid YYYY-MM-DD date.',
      'Row 3: date "2026-13-40" must be a valid YYYY-MM-DD date.',
    ]);
  });

  test("refuses a cross-currency transfer without a received amount", () => {
    const idrSource: Source = {
      ...source,
      currency: "IDR",
      id: "src_2",
      name: "Rupiah",
    };
    const parsed = parseCsv(
      "Date,Title,Amount,Source,Destination source,Type\n2026-06-03,Move,100,Wallet,Rupiah,transfer",
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source, idrSource],
    });

    expect(result.inputs.length).toBe(0);
    expect(result.errors[0]).toBe(
      'Row 2: cross-currency transfer to "Rupiah" needs a converted received amount; import it manually.',
    );
  });

  test("refuses a row whose currency disagrees with its source", () => {
    const idrSource: Source = {
      ...source,
      currency: "IDR",
      id: "src_2",
      name: "Rupiah",
    };
    const parsed = parseCsv(
      "Date,Title,Amount,Currency,Source\n2026-01-05,Dinner,20,USD,Rupiah",
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source, idrSource],
    });

    expect(result.inputs.length).toBe(0);
    expect(result.errors[0]).toBe(
      'Row 2: currency "USD" must match source "Rupiah" (IDR).',
    );
  });

  test("checks the currency against the fallback source too", () => {
    const parsed = parseCsv(
      "Date,Title,Amount,Currency\n2026-01-05,Dinner,20,EUR",
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      defaultSourceId: "src_1",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source],
    });

    expect(result.inputs.length).toBe(0);
    expect(result.errors[0]).toBe(
      'Row 2: currency "EUR" must match source "Wallet" (USD).',
    );
  });

  test("uses the source currency when the row omits one", () => {
    const idrSource: Source = {
      ...source,
      currency: "IDR",
      id: "src_2",
      name: "Rupiah",
    };
    const parsed = parseCsv(
      "Date,Title,Amount,Source\n2026-01-05,Dinner,20000,Rupiah",
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source, idrSource],
    });

    expect(result.errors.length).toBe(0);
    expect(result.inputs[0].currency).toBe("IDR");
    expect(result.inputs[0].sourceId).toBe("src_2");
  });

  test("reports missing source names", () => {
    const parsed = parseCsv(
      "Date,Title,Amount,Source\n2026-06-03,Lunch,12.50,Missing",
    );
    const result = buildTransactionsFromCsv({
      categories: [category],
      defaultCurrency: "USD",
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
      sources: [source],
    });

    expect(result.inputs.length).toBe(0);
    expect(result.errors[0]).toBe('Row 2: source "Missing" was not found.');
  });
});
