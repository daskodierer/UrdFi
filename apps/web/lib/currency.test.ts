import { describe, expect, test } from "bun:test";

import {
  currencyDecimals,
  parseAmount,
  parseCurrencyAmount,
  parseMoneyValue,
} from "@/lib/currency";

describe("parseAmount", () => {
  test("reads US-style thousands and decimals", () => {
    expect(parseAmount("1,000")).toBe(1000);
    expect(parseAmount("1,234.56")).toBe(1234.56);
    expect(parseAmount("50000")).toBe(50000);
  });

  test("reads EU/IDR grouping without corrupting the value", () => {
    // The comma-only parser used to turn these into 10, 1234, and NaN->0.
    expect(parseAmount("10.000")).toBe(10000);
    expect(parseAmount("1.234.567")).toBe(1234567);
    expect(parseAmount("1.234,56")).toBe(1234.56);
    expect(parseAmount("12,34")).toBe(12.34);
    expect(parseAmount("1.234.567,89")).toBe(1234567.89);
  });

  test("tolerates symbols and empty/garbage input", () => {
    expect(parseAmount("$5")).toBe(5);
    expect(parseAmount("")).toBe(0);
    expect(parseAmount("abc")).toBe(0);
  });
});

describe("parseMoneyValue", () => {
  test("returns null when there is no number", () => {
    expect(parseMoneyValue("")).toBe(null);
    expect(parseMoneyValue("   ")).toBe(null);
    expect(parseMoneyValue("abc")).toBe(null);
  });

  test("handles accounting and signed negatives", () => {
    expect(parseMoneyValue("(50.00)")).toBe(-50);
    expect(parseMoneyValue("(150)")).toBe(-150);
    expect(parseMoneyValue("($1,234.56)")).toBe(-1234.56);
    expect(parseMoneyValue("(Rp 250.000)")).toBe(-250000);
    expect(parseMoneyValue("(12,345 IDR)")).toBe(-12345);
    expect(parseMoneyValue("(.50)")).toBe(-0.5);
    expect(parseMoneyValue("-$5.00")).toBe(-5);
    expect(parseMoneyValue("Refund: -1.234,56")).toBe(-1234.56);
  });

  test("a parenthesised note is not an accounting negative", () => {
    // CSV and share-text amount cells carry free-form notes; only a
    // parenthesised *number* flips the sign.
    expect(parseMoneyValue("150 (cash)")).toBe(150);
    expect(parseMoneyValue("12.50 (equal)")).toBe(12.5);
    expect(parseMoneyValue("Alice: 25.00 (split)")).toBe(25);
    expect(parseMoneyValue("1,200.00 (rent)")).toBe(1200);
    expect(parseMoneyValue("100 (approx)")).toBe(100);
    expect(parseMoneyValue("(cash)")).toBe(null);
  });

  test("agrees with parseCurrencyAmount's 0 fallback", () => {
    expect(parseCurrencyAmount("")).toBe(0);
    expect(parseCurrencyAmount("Rp 12.345")).toBe(12345);
  });
});

describe("parseMoneyValue thousands vs. decimal separator", () => {
  test("a leading zero is decimals, never a thousands group", () => {
    // "0.750" in the amount field used to book a 750 expense.
    expect(parseMoneyValue("0.750")).toBe(0.75);
    expect(parseMoneyValue("0,750")).toBe(0.75);
    expect(parseMoneyValue("0.005")).toBe(0.005);
    expect(parseMoneyValue("0,005")).toBe(0.005);
    expect(parseMoneyValue("$0.750")).toBe(0.75);
    expect(parseMoneyValue("0.00")).toBe(0);
    expect(parseMoneyValue("0.5")).toBe(0.5);
    expect(parseMoneyValue(".50")).toBe(0.5);
    // Rupiah grouping does not override it — a group still cannot start with 0.
    expect(parseMoneyValue("Rp 0.750")).toBe(0.75);
  });

  test("a second separator settles the roles before the heuristics run", () => {
    expect(parseMoneyValue("1,234.567")).toBe(1234.567);
    expect(parseMoneyValue("1,234,567.890")).toBe(1234567.89);
    expect(parseMoneyValue("1.234,567")).toBe(1234.567);
    expect(parseMoneyValue("Rp 1.234,56")).toBe(1234.56);
  });

  test("keeps reading a lone separator before three digits as grouping", () => {
    // Genuinely ambiguous and deliberately unchanged: EU/IDR input needs it.
    expect(parseMoneyValue("1.500")).toBe(1500);
    expect(parseMoneyValue("10.500")).toBe(10500);
    expect(parseMoneyValue("1,000")).toBe(1000);
    expect(parseMoneyValue("Rp 250.000")).toBe(250000);
    expect(parseMoneyValue("Rp 12.345")).toBe(12345);
    expect(parseMoneyValue("IDR 1.234.567")).toBe(1234567);
  });

  test("reads plain decimals of one or two places", () => {
    expect(parseMoneyValue("12.50")).toBe(12.5);
    expect(parseMoneyValue("12,50")).toBe(12.5);
    expect(parseMoneyValue("1,234.56")).toBe(1234.56);
    expect(parseMoneyValue("1,234,567.89")).toBe(1234567.89);
  });
});

describe("currencyDecimals", () => {
  test("is 0 for IDR/JPY and 2 otherwise", () => {
    expect(currencyDecimals("IDR")).toBe(0);
    expect(currencyDecimals("jpy")).toBe(0);
    expect(currencyDecimals("USD")).toBe(2);
    expect(currencyDecimals("eur")).toBe(2);
  });
});
