"use client";

import { ChartPie, RefreshCcw, WalletCards } from "lucide-react";
import { useState } from "react";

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
import { formatMoney } from "@/lib/currency";
import type { MissingFxPair } from "@/lib/fx/summary";
import {
  summarizePeriodInCurrency,
  summarizeSourceBalancesInCurrency,
} from "@/lib/fx/summary";
import { cn } from "@/lib/utils";

function uniquePairs(pairs: MissingFxPair[]) {
  return pairs.filter(
    (pair, index) => pairs.findIndex((item) => item.id === pair.id) === index,
  );
}

export default function ReportsPage() {
  const {
    fxRates,
    refreshFxRate,
    settings,
    sources,
    transactions,
  } = useFinance();
  const [status, setStatus] = useState<string | null>(null);
  const now = new Date();
  const activeSources = sources.filter((source) => !source.archived);
  const periodSummary = summarizePeriodInCurrency({
    fxRates,
    month: now,
    sources,
    targetCurrency: settings.primaryCurrency,
    transactions,
  });
  const sourceSummary = summarizeSourceBalancesInCurrency({
    fxRates,
    sources: activeSources,
    targetCurrency: settings.primaryCurrency,
    transactions,
  });
  const missingPairs = uniquePairs([
    ...periodSummary.missingPairs,
    ...sourceSummary.missingPairs,
  ]);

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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <ChartPie aria-hidden="true" className="h-7 w-7 text-primary" />
          <div>
            <h1 className="text-3xl font-semibold">Reports</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {now.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {status ? <Badge>{status}</Badge> : null}
          {missingPairs.length > 0 ? (
            <Button onClick={refreshMissingRates} type="button" variant="outline">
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
              {formatMoney(periodSummary.income, settings.primaryCurrency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Expense</CardDescription>
            <CardTitle className="text-2xl">
              {formatMoney(periodSummary.expense, settings.primaryCurrency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Net</CardDescription>
            <CardTitle
              className={cn(
                "text-2xl",
                periodSummary.net < 0 ? "text-destructive" : "text-primary",
              )}
            >
              {formatMoney(periodSummary.net, settings.primaryCurrency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Skipped</CardDescription>
            <CardTitle className="text-2xl">{periodSummary.skipped}</CardTitle>
            <CardDescription>Missing FX rates</CardDescription>
          </CardHeader>
        </Card>
      </div>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <WalletCards aria-hidden="true" className="h-5 w-5 text-primary" />
              <CardTitle>Source balances</CardTitle>
            </div>
            <CardDescription>
              Converted to {settings.primaryCurrency}.
            </CardDescription>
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
                          {formatMoney(
                            item.convertedBalance,
                            settings.primaryCurrency,
                          )}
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
                {periodSummary.staleRateUses + sourceSummary.staleRateUses}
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
