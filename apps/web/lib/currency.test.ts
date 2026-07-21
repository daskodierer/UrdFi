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
    expect(parseMoneyValue("-$5.00")).toBe(-5);
  });

  test("agrees with parseCurrencyAmount's 0 fallback", () => {
    expect(parseCurrencyAmount("")).toBe(0);
    expect(parseCurrencyAmount("Rp 12.345")).toBe(12345);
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
