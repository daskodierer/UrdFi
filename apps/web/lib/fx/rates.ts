import type { FxRate } from "@/lib/finance/types";

export const FX_RATE_PROVIDER = "frankfurter";
export const FX_RATE_TTL_MS = 24 * 60 * 60 * 1000;
const FRANKFURTER_API_BASE = "https://api.frankfurter.dev";

export type FxRateLookup = {
  rate: number;
  record?: FxRate;
  status: "fresh" | "identity" | "stale";
};

type FetchFxRateInput = {
  baseCurrency: string;
  quoteCurrency: string;
};

type FetchFxRateOptions = {
  fetchImpl?: typeof fetch;
  now?: Date;
};

type FrankfurterRateResponse = {
  base?: string;
  date?: string;
  quote?: string;
  rate?: number;
};

export function normalizeCurrency(currency: string) {
  return currency.trim().toUpperCase();
}

export function getFxRateId(baseCurrency: string, quoteCurrency: string) {
  return `${normalizeCurrency(baseCurrency)}_${normalizeCurrency(quoteCurrency)}`;
}

export function isFxRateExpired(rate: FxRate, now = new Date()) {
  return new Date(rate.expiresAt).getTime() <= now.getTime();
}

export function getFxRateLookup(input: {
  baseCurrency: string;
  quoteCurrency: string;
  rates: FxRate[];
  now?: Date;
}): FxRateLookup | undefined {
  const baseCurrency = normalizeCurrency(input.baseCurrency);
  const quoteCurrency = normalizeCurrency(input.quoteCurrency);

  if (baseCurrency === quoteCurrency) {
    return {
      rate: 1,
      status: "identity",
    };
  }

  const record = input.rates.find(
    (rate) => rate.id === getFxRateId(baseCurrency, quoteCurrency),
  );

  if (!record) {
    return undefined;
  }

  return {
    rate: record.rate,
    record,
    status: isFxRateExpired(record, input.now) ? "stale" : "fresh",
  };
}

export function convertAmount(input: {
  amount: number;
  baseCurrency: string;
  quoteCurrency: string;
  rates: FxRate[];
  now?: Date;
}) {
  const lookup = getFxRateLookup(input);

  if (!lookup) {
    return undefined;
  }

  return {
    amount: input.amount * lookup.rate,
    lookup,
  };
}

export function roundCurrencyAmount(amount: number, currency: string) {
  const fractionDigits =
    normalizeCurrency(currency) === "IDR" || normalizeCurrency(currency) === "JPY"
      ? 0
      : 2;
  const factor = 10 ** fractionDigits;

  return Math.round(amount * factor) / factor;
}

export async function fetchFxRate(
  input: FetchFxRateInput,
  options: FetchFxRateOptions = {},
): Promise<FxRate> {
  const baseCurrency = normalizeCurrency(input.baseCurrency);
  const quoteCurrency = normalizeCurrency(input.quoteCurrency);
  const now = options.now ?? new Date();

  if (baseCurrency === quoteCurrency) {
    throw new Error("FX rate fetch is not needed for matching currencies.");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(
    `${FRANKFURTER_API_BASE}/v2/rate/${encodeURIComponent(
      baseCurrency,
    )}/${encodeURIComponent(quoteCurrency)}`,
  );

  if (!response.ok) {
    throw new Error(`FX rate request failed with ${response.status}.`);
  }

  const data = (await response.json()) as FrankfurterRateResponse;
  const rate = Number(data.rate);

  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("FX rate response did not include a usable rate.");
  }

  const timestamp = now.toISOString();

  return {
    baseCurrency,
    createdAt: timestamp,
    expiresAt: new Date(now.getTime() + FX_RATE_TTL_MS).toISOString(),
    fetchedAt: timestamp,
    id: getFxRateId(baseCurrency, quoteCurrency),
    provider: FX_RATE_PROVIDER,
    providerDate: data.date ?? timestamp.slice(0, 10),
    quoteCurrency,
    rate,
    updatedAt: timestamp,
  };
}
