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

export function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    currency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: currency === "IDR" || currency === "JPY" ? 0 : 2,
    minimumFractionDigits: currency === "IDR" || currency === "JPY" ? 0 : 2,
    style: "currency",
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function parseAmount(value: string) {
  const normalized = value.replace(/,/g, "").trim();
  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : 0;
}

