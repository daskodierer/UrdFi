export const CURRENCY_OPTIONS = [
  "USD",
  "EUR",
  "GBP",
  "IDR",
  "THB",
  "SGD",
  "JPY",
  "AUD",
  "CAD",
  "CHF",
] as const;

// Minor-unit count per currency. IDR/JPY are 0-decimal; everything else is 2.
// The single source of truth for both formatting and money rounding so on-screen
// shares and stored/settled amounts agree.
export function currencyDecimals(currency: string): number {
  const code = currency.trim().toUpperCase();

  return code === "IDR" || code === "JPY" ? 0 : 2;
}

export function formatMoney(amount: number, currency: string) {
  const digits = currencyDecimals(currency);

  return new Intl.NumberFormat(undefined, {
    currency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
    style: "currency",
  }).format(Number.isFinite(amount) ? amount : 0);
}

// An accounting negative is a parenthesised *number* — "(150)", "($1,234.56)".
// Anything else between the parens is a note ("150 (cash)") and must not flip
// the sign, so nothing but a currency marker may sit next to the digits.
const ACCOUNTING_NEGATIVE =
  /\(\s*(?:[$€£]|rp|idr|usd|eur|gbp)?[.,\s]*\d[\d.,\s]*(?:[$€£]|rp|idr|usd|eur|gbp)?\s*\)/i;

// The one locale-aware money parser for the whole app. Handles thousands vs.
// decimal separators (US "1,234.56", EU/IDR "1.234,56"), rupiah grouping,
// currency symbols, and accounting/parenthesised negatives. Returns null when
// there is no parseable number so callers can pick their own fallback (0 for
// UI inputs, NaN for CSV's "amount is required" check).
export function parseMoneyValue(value: string): number | null {
  const trimmed = value.trim();

  if (!/\d/.test(trimmed)) {
    return null;
  }

  const negative =
    ACCOUNTING_NEGATIVE.test(trimmed) ||
    /(^|[:\s])- ?(?:[$€£]|\d|rp\b|idr\b|usd\b|eur\b|gbp\b)/i.test(trimmed);
  const hasRupiah = /\b(idr|rp)\b/i.test(trimmed);
  const numeric = trimmed
    .replace(/[^\d.,-]/g, "")
    .replace(/^-/, "")
    .replace(/-/g, "");
  const lastComma = numeric.lastIndexOf(",");
  const lastDot = numeric.lastIndexOf(".");
  const separator = lastComma > lastDot ? "," : lastDot > -1 ? "." : "";
  let normalized = numeric;

  if (separator) {
    const parts = numeric.split(separator);
    const finalGroup = parts.at(-1) ?? "";
    const otherSeparator = separator === "," ? "." : ",";
    // Two cases where grouping is impossible, so the heuristics below must not
    // run: the other separator is present too, which already fixed the roles
    // ("1,234.567"), and a leading group starting with 0, which no thousands
    // group ever does ("0.750" is 0.75, never 750).
    const groupingRuledOut =
      numeric.includes(otherSeparator) || numeric.startsWith("0");
    // Everything left is the documented ambiguity: a lone separator before
    // three digits reads as grouping, so "1.500" and "Rp 250.000" survive.
    const looksLikeThousands =
      !groupingRuledOut &&
      (hasRupiah ||
        (finalGroup.length === 3 && parts.length > 1) ||
        parts.length > 2);

    normalized = looksLikeThousands
      ? numeric.replace(/[.,]/g, "")
      : `${parts.slice(0, -1).join("").replace(/[.,]/g, "")}.${finalGroup}`;
  }

  const parsed = Number(normalized);

  if (!Number.isFinite(parsed)) {
    return null;
  }

  return negative ? -parsed : parsed;
}

// Locale-aware parse with a 0 fallback (for currency displays / share text).
export function parseCurrencyAmount(value: string): number {
  return parseMoneyValue(value) ?? 0;
}

// Locale-aware parse for manual amount inputs. 0 on empty/invalid.
export function parseAmount(value: string): number {
  return parseCurrencyAmount(value);
}

