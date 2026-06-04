"use client";

import { CalendarRange, ChartPie, RefreshCcw, WalletCards } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { CategoryPie } from "@/components/charts/category-pie";
import { FlowLineChart } from "@/components/charts/flow-line";
import { EmptyState } from "@/components/empty-state";
import { useFinance } from "@/components/finance-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/currency";
import { toDateKey } from "@/lib/finance/dates";
import type { MissingFxPair } from "@/lib/fx/summary";
import {
  summarizeCategorySpendInCurrency,
  summarizeFlowSeriesInCurrency,
  summarizeRangeInCurrency,
  summarizeSourceBalancesInCurrency,
} from "@/lib/fx/summary";
import { cn } from "@/lib/utils";

const UNCATEGORIZED_COLOR = "#94a3b8";
const INCOME_COLOR = "hsl(var(--primary))";
const EXPENSE_COLOR = "hsl(var(--destructive))";

function uniquePairs(pairs: MissingFxPair[]) {
  return pairs.filter(
    (pair, index) => pairs.findIndex((item) => item.id === pair.id) === index,
  );
}

function defaultRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  return { fromKey: toDateKey(start), toKey: toDateKey(end) };
}

export default function ReportsPage() {
  const {
    categories,
    fxRates,
    refreshFxRate,
    settings,
    sources,
    transactions,
  } = useFinance();
  const [status, setStatus] = useState<string | null>(null);
  const [range, setRange] = useState(defaultRange);
  const autoFetchedPairs = useRef(new Set<string>());
  const targetCurrency = settings.primaryCurrency;
  const activeSources = sources.filter((source) => !source.archived);

  const rangeSummary = summarizeRangeInCurrency({
    fromKey: range.fromKey,
    fxRates,
    sources,
    targetCurrency,
    toKey: range.toKey,
    transactions,
  });
  const categorySpend = summarizeCategorySpendInCurrency({
    fromKey: range.fromKey,
    fxRates,
    sources,
    targetCurrency,
    toKey: range.toKey,
    transactions,
  });
  const flow = summarizeFlowSeriesInCurrency({
    fromKey: range.fromKey,
    fxRates,
    sources,
    targetCurrency,
    toKey: range.toKey,
    transactions,
  });
  const sourceSummary = summarizeSourceBalancesInCurrency({
    fxRates,
    sources: activeSources,
    targetCurrency,
    transactions,
  });

  const categoryById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const slices = categorySpend.categories.map((entry) => {
    const category = entry.categoryId
      ? categoryById.get(entry.categoryId)
      : undefined;

    return {
      color: category?.color ?? UNCATEGORIZED_COLOR,
      label: category?.name ?? "Uncategorized",
      value: entry.amount,
    };
  });

  const flowSeries = [
    {
      color: INCOME_COLOR,
      label: "Income",
      values: flow.points.map((point) => point.income),
    },
    {
      color: EXPENSE_COLOR,
      label: "Expense",
      values: flow.points.map((point) => point.expense),
    },
  ];
  const flowLabels = flow.points.map((point) => point.dateKey.slice(5));
  const hasFlow = flow.points.some(
    (point) => point.income > 0 || point.expense > 0,
  );

  const missingPairs = uniquePairs([
    ...rangeSummary.missingPairs,
    ...categorySpend.missingPairs,
    ...flow.missingPairs,
    ...sourceSummary.missingPairs,
  ]);
  const missingPairSnapshot = missingPairs
    .map((pair) => `${pair.id}:${pair.baseCurrency}:${pair.quoteCurrency}`)
    .join("|");

  useEffect(() => {
    const pairsToFetch = missingPairSnapshot
      ? missingPairSnapshot
          .split("|")
          .map((entry) => {
            const [id, baseCurrency, quoteCurrency] = entry.split(":");

            return { baseCurrency, id, quoteCurrency };
          })
          .filter((pair) => pair.id && !autoFetchedPairs.current.has(pair.id))
      : [];

    if (pairsToFetch.length === 0) {
      return;
    }

    let active = true;

    for (const pair of pairsToFetch) {
      autoFetchedPairs.current.add(pair.id);
    }

    void (async () => {
      setStatus("Fetching missing FX rates...");

      for (const pair of pairsToFetch) {
        try {
          await refreshFxRate({
            baseCurrency: pair.baseCurrency,
            quoteCurrency: pair.quoteCurrency,
          });

          if (active) {
            setStatus(`${pair.baseCurrency} to ${pair.quoteCurrency} saved.`);
          }
        } catch {
          if (active) {
            setStatus(
              `${pair.baseCurrency} to ${pair.quoteCurrency} unavailable.`,
            );
          }
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [missingPairSnapshot, refreshFxRate]);

  async function refreshPair(pair: MissingFxPair) {
    setStatus(`Fetching ${pair.baseCurrency} to ${pair.quoteCurrency}...`);

    try {
      await refreshFxRate({
        baseCurrency: pair.baseCurrency,
        quoteCurrency: pair.quoteCurrency,
      });
      setStatus(`${pair.baseCurrency} to ${pair.quoteCurrency} saved.`);
    } catch {
      setStatus(`${pair.baseCurrency} to ${pair.quoteCurrency} unavailable.`);
    }
  }

  async function refreshMissingRates() {
    for (const pair of missingPairs) {
      await refreshPair(pair);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <ChartPie aria-hidden="true" className="h-7 w-7 text-primary" />
          <div>
            <h1 className="text-3xl font-semibold">Reports</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Spending and cash flow over a date range.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <CalendarRange
            aria-hidden="true"
            className="mb-2.5 h-4 w-4 text-muted-foreground"
          />
          <div className="grid gap-1">
            <label
              className="text-xs text-muted-foreground"
              htmlFor="report-from"
            >
              From
            </label>
            <Input
              className="w-40"
              id="report-from"
              max={range.toKey}
              onChange={(event) =>
                setRange((current) => ({
                  ...current,
                  fromKey: event.target.value,
                }))
              }
              type="date"
              value={range.fromKey}
            />
          </div>
          <div className="grid gap-1">
            <label
              className="text-xs text-muted-foreground"
              htmlFor="report-to"
            >
              To
            </label>
            <Input
              className="w-40"
              id="report-to"
              min={range.fromKey}
              onChange={(event) =>
                setRange((current) => ({
                  ...current,
                  toKey: event.target.value,
                }))
              }
              type="date"
              value={range.toKey}
            />
          </div>
          {status ? <Badge className="mb-2.5">{status}</Badge> : null}
          {missingPairs.length > 0 ? (
            <Button
              className="mb-1"
              onClick={refreshMissingRates}
              type="button"
              variant="outline"
            >
              <RefreshCcw aria-hidden="true" className="h-4 w-4" />
              Refresh rates
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>Income</CardDescription>
            <CardTitle className="text-2xl">
              {formatMoney(rangeSummary.income, targetCurrency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Expense</CardDescription>
            <CardTitle className="text-2xl">
              {formatMoney(rangeSummary.expense, targetCurrency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Net</CardDescription>
            <CardTitle
              className={cn(
                "text-2xl",
                rangeSummary.net < 0 ? "text-destructive" : "text-primary",
              )}
            >
              {formatMoney(rangeSummary.net, targetCurrency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Skipped</CardDescription>
            <CardTitle className="text-2xl">{rangeSummary.skipped}</CardTitle>
            <CardDescription>Missing FX rates</CardDescription>
          </CardHeader>
        </Card>
      </div>

      <section className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ChartPie aria-hidden="true" className="h-5 w-5 text-primary" />
              <CardTitle>Spending by category</CardTitle>
            </div>
            <CardDescription>
              Net of refunds, converted to {targetCurrency}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {slices.length > 0 ? (
              <div className="flex flex-col items-center gap-6 sm:flex-row">
                <CategoryPie
                  centerLabel={formatMoney(categorySpend.total, targetCurrency)}
                  centerSubLabel="spent"
                  slices={slices}
                />
                <ul className="w-full space-y-2">
                  {slices.map((slice) => (
                    <li
                      className="flex items-center justify-between gap-3 text-sm"
                      key={slice.label}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className="truncate">{slice.label}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="font-medium">
                          {formatMoney(slice.value, targetCurrency)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {categorySpend.total > 0
                            ? Math.round(
                                (slice.value / categorySpend.total) * 100,
                              )
                            : 0}
                          %
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <EmptyState className="min-h-44" title="No spending in range" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Income vs expense</CardTitle>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: INCOME_COLOR }}
                  />
                  Income
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: EXPENSE_COLOR }}
                  />
                  Expense
                </span>
              </div>
            </div>
            <CardDescription>
              Daily totals, converted to {targetCurrency}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {hasFlow ? (
              <FlowLineChart
                formatValue={(value) => formatMoney(value, targetCurrency)}
                labels={flowLabels}
                series={flowSeries}
              />
            ) : (
              <EmptyState className="min-h-44" title="No activity in range" />
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <WalletCards
                aria-hidden="true"
                className="h-5 w-5 text-primary"
              />
              <CardTitle>Source balances</CardTitle>
            </div>
            <CardDescription>Converted to {targetCurrency}.</CardDescription>
          </CardHeader>
          <CardContent>
            {sourceSummary.convertedSources.length > 0 ? (
              <div className="grid gap-3">
                {sourceSummary.convertedSources.map((item) => (
                  <div
                    className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                    key={item.source.id}
                  >
                    <div>
                      <p className="font-medium">{item.source.name}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {formatMoney(item.nativeBalance, item.source.currency)}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      {item.convertedBalance === undefined ? (
                        <Badge>Needs FX</Badge>
                      ) : (
                        <p className="font-semibold">
                          {formatMoney(item.convertedBalance, targetCurrency)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState className="min-h-36" title="No sources" />
            )}
          </CardContent>
        </Card>

        <section className="rounded-lg border bg-card p-5">
          <h2 className="text-lg font-semibold">FX cache</h2>
          <div className="mt-4 grid gap-3">
            <div className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground">Saved rates</p>
              <p className="mt-1 text-2xl font-semibold">{fxRates.length}</p>
            </div>
            <div className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground">Stale uses</p>
              <p className="mt-1 text-2xl font-semibold">
                {rangeSummary.staleRateUses + sourceSummary.staleRateUses}
              </p>
            </div>
          </div>

          {missingPairs.length > 0 ? (
            <div className="mt-5 space-y-3">
              <h3 className="text-sm font-medium">Missing rates</h3>
              {missingPairs.map((pair) => (
                <div
                  className="flex items-center justify-between gap-3 rounded-md border p-3"
                  key={pair.id}
                >
                  <span className="text-sm">
                    {pair.baseCurrency} to {pair.quoteCurrency}
                  </span>
                  <Button
                    onClick={() => refreshPair(pair)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <RefreshCcw aria-hidden="true" className="h-4 w-4" />
                    Fetch
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">
              All visible converted amounts have a saved rate.
            </p>
          )}
        </section>
      </section>
    </div>
  );
}
