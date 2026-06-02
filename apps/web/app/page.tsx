"use client";

import Link from "next/link";
import { CalendarDays, Plus, Repeat, Tags, WalletCards } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { useFinance } from "@/components/finance-provider";
import { IconBadge } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatMoney } from "@/lib/currency";
import { computeSourceBalance } from "@/lib/finance/balances";
import type { Transaction } from "@/lib/finance/types";
import { summarizePeriodInCurrency } from "@/lib/fx/summary";
import { summarizeSubscriptionMonth } from "@/lib/recurring/engine";
import { cn } from "@/lib/utils";

function getCalendarCells(month: Date) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const cells: Array<Date | null> = [];

  for (let index = 0; index < firstDay; index += 1) {
    cells.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(year, monthIndex, day));
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return cells;
}

function transactionsForDay(transactions: Transaction[], day: Date) {
  return transactions.filter((transaction) => {
    const date = new Date(transaction.date);

    return (
      date.getFullYear() === day.getFullYear() &&
      date.getMonth() === day.getMonth() &&
      date.getDate() === day.getDate()
    );
  });
}

export default function HomePage() {
  const {
    categories,
    fxRates,
    isLoading,
    recurringOccurrences,
    recurringRules,
    settings,
    sources,
    transactions,
  } = useFinance();
  const now = new Date();
  const calendarCells = getCalendarCells(now);
  const periodSummary = summarizePeriodInCurrency({
    fxRates,
    month: now,
    sources,
    targetCurrency: settings.primaryCurrency,
    transactions,
  });
  const activeSources = sources.filter((source) => !source.archived);
  const activeCategories = categories.filter((category) => !category.archived);
  const balances = activeSources.map((source) => ({
    balance: computeSourceBalance(source, transactions),
    source,
  }));
  const subscriptionSummary = summarizeSubscriptionMonth({
    currency: settings.primaryCurrency,
    month: now,
    records: recurringOccurrences,
    rules: recurringRules,
  });
  const today = new Date();

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div
            className="h-32 animate-pulse rounded-lg border bg-muted"
            key={item}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold">Home</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {now.toLocaleDateString(undefined, {
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/sources">
              <WalletCards aria-hidden="true" className="h-4 w-4" />
              Source
            </Link>
          </Button>
          <Button asChild>
            <Link href="/categories">
              <Plus aria-hidden="true" className="h-4 w-4" />
              Category
            </Link>
          </Button>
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
            {periodSummary.skipped > 0 ? (
              <CardDescription>
                {periodSummary.skipped} skipped, missing FX
              </CardDescription>
            ) : null}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <Repeat aria-hidden="true" className="h-4 w-4" />
              Subscriptions
            </CardDescription>
            <CardTitle className="text-2xl">
              {formatMoney(subscriptionSummary.total, settings.primaryCurrency)}
            </CardTitle>
            <CardDescription>
              {subscriptionSummary.count} this month
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="rounded-lg border bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays aria-hidden="true" className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-semibold">Calendar</h2>
            </div>
            <Badge>{transactions.length} entries</Badge>
          </div>

          <div className="grid grid-cols-7 border-l border-t text-center text-xs font-medium text-muted-foreground">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div className="border-b border-r py-2" key={day}>
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 border-l">
            {calendarCells.map((day, index) => {
              const dayTransactions = day
                ? transactionsForDay(transactions, day)
                : [];
              const isToday =
                day &&
                day.getFullYear() === today.getFullYear() &&
                day.getMonth() === today.getMonth() &&
                day.getDate() === today.getDate();

              return (
                <div
                  className={cn(
                    "min-h-24 border-b border-r p-2 text-left",
                    !day && "bg-muted/35",
                  )}
                  key={`${day?.toISOString() ?? "empty"}-${index}`}
                >
                  {day ? (
                    <>
                      <span
                        className={cn(
                          "inline-flex h-7 w-7 items-center justify-center rounded-md text-sm",
                          isToday && "bg-primary text-primary-foreground",
                        )}
                      >
                        {day.getDate()}
                      </span>
                      <div className="mt-2 space-y-1">
                        {dayTransactions.slice(0, 2).map((transaction) => (
                          <div
                            className="truncate rounded-sm bg-muted px-2 py-1 text-xs"
                            key={transaction.id}
                          >
                            {transaction.title}
                          </div>
                        ))}
                      </div>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <section className="rounded-lg border bg-card p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Sources</h2>
              <Button asChild size="sm" variant="outline">
                <Link href="/sources">
                  <WalletCards aria-hidden="true" className="h-4 w-4" />
                  Manage
                </Link>
              </Button>
            </div>
            {balances.length > 0 ? (
              <div className="space-y-3">
                {balances.slice(0, 4).map(({ balance, source }) => (
                  <div
                    className="flex items-center justify-between gap-3"
                    key={source.id}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <IconBadge color={source.color} icon={source.icon} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {source.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {source.currency}
                        </p>
                      </div>
                    </div>
                    <p className="text-sm font-semibold">
                      {formatMoney(balance, source.currency)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                action={
                  <Button asChild size="sm">
                    <Link href="/sources">Add source</Link>
                  </Button>
                }
                title="No sources"
              />
            )}
          </section>

          <section className="rounded-lg border bg-card p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Categories</h2>
              <Button asChild size="sm" variant="outline">
                <Link href="/categories">
                  <Tags aria-hidden="true" className="h-4 w-4" />
                  Manage
                </Link>
              </Button>
            </div>
            {activeCategories.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {activeCategories.slice(0, 10).map((category) => (
                  <Badge
                    className="gap-2 border-transparent bg-muted text-foreground"
                    key={category.id}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: category.color }}
                    />
                    {category.name}
                  </Badge>
                ))}
              </div>
            ) : (
              <EmptyState
                action={
                  <Button asChild size="sm">
                    <Link href="/categories">Add category</Link>
                  </Button>
                }
                title="No categories"
              />
            )}
          </section>
        </div>
      </section>

      <Button
        aria-label="Add transaction"
        asChild
        className="fixed bottom-20 right-4 z-30 h-12 w-12 rounded-full p-0 shadow-lg lg:bottom-6 lg:right-6"
        size="icon"
      >
        <Link href="/transactions">
          <Plus aria-hidden="true" className="h-5 w-5" />
        </Link>
      </Button>
    </div>
  );
}
