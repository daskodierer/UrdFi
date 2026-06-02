"use client";

import {
  Archive,
  Edit3,
  PiggyBank,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";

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
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { computeBudgetPeriod } from "@/lib/budgets/math";
import { CURRENCY_OPTIONS, formatMoney, parseAmount } from "@/lib/currency";
import type {
  Budget,
  BudgetCoverMode,
  BudgetInput,
  BudgetScope,
} from "@/lib/finance/types";
import { cn } from "@/lib/utils";

type BudgetFormState = {
  archived: boolean;
  coverMode: BudgetCoverMode;
  currency: string;
  monthlyLimit: string;
  name: string;
  scope: BudgetScope;
  sourceId: string;
};

const EMPTY_FORM: BudgetFormState = {
  archived: false,
  coverMode: "full-paid",
  currency: "USD",
  monthlyLimit: "",
  name: "Monthly budget",
  scope: "total",
  sourceId: "",
};

function budgetToForm(budget: Budget): BudgetFormState {
  return {
    archived: budget.archived,
    coverMode: budget.coverMode,
    currency: budget.currency,
    monthlyLimit: String(budget.monthlyLimit),
    name: budget.name,
    scope: budget.scope,
    sourceId: budget.sourceId ?? "",
  };
}

function formToInput(form: BudgetFormState): BudgetInput {
  return {
    archived: form.archived,
    coverMode: form.coverMode,
    currency: form.currency,
    monthlyLimit: parseAmount(form.monthlyLimit),
    name: form.name.trim(),
    scope: form.scope,
    sourceId: form.scope === "source" ? form.sourceId : undefined,
  };
}

function percentWidth(percentUsed: number) {
  return `${Math.min(Math.max(percentUsed, 0), 100)}%`;
}

export default function BudgetsPage() {
  const {
    addBudget,
    budgets,
    coverExpenses,
    coverParticipants,
    deleteBudget,
    settings,
    sources,
    transactions,
    updateBudget,
  } = useFinance();
  const activeSources = sources.filter((source) => !source.archived);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BudgetFormState>({
    ...EMPTY_FORM,
    currency: settings.primaryCurrency,
  });
  const currentMonth = useMemo(() => new Date(), []);
  const sortedBudgets = useMemo(
    () =>
      [...budgets].sort((a, b) =>
        a.archived === b.archived
          ? a.name.localeCompare(b.name)
          : a.archived
            ? 1
            : -1,
      ),
    [budgets],
  );
  const activeBudgetSummaries = sortedBudgets
    .filter((budget) => !budget.archived)
    .map((budget) => ({
      budget,
      summary: computeBudgetPeriod({
        budget,
        coverExpenses,
        coverParticipants,
        month: currentMonth,
        transactions,
      }),
    }));
  const primaryCurrencyRemaining = activeBudgetSummaries
    .filter((item) => item.budget.currency === settings.primaryCurrency)
    .reduce((sum, item) => sum + item.summary.remaining, 0);
  const canSave =
    form.name.trim().length > 0 &&
    parseAmount(form.monthlyLimit) > 0 &&
    (form.scope !== "source" || form.sourceId.length > 0);

  function updateForm(patch: Partial<BudgetFormState>) {
    setForm((current) => ({
      ...current,
      ...patch,
    }));
  }

  function resetForm() {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      currency: settings.primaryCurrency,
    });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSave) {
      return;
    }

    if (editingId) {
      await updateBudget(editingId, formToInput(form));
    } else {
      await addBudget(formToInput(form));
    }

    resetForm();
  }

  return (
    <div className="grid gap-6 2xl:grid-cols-[420px_minmax(0,1fr)]">
      <section className="rounded-lg border bg-card p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PiggyBank aria-hidden="true" className="h-7 w-7 text-primary" />
            <div>
              <h1 className="text-2xl font-semibold">Budgets</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {editingId ? "Edit monthly cap" : "Add monthly cap"}
              </p>
            </div>
          </div>
          {editingId ? (
            <Button onClick={resetForm} size="sm" type="button" variant="outline">
              <X aria-hidden="true" className="h-4 w-4" />
              Cancel
            </Button>
          ) : null}
        </div>

        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="budget-name">Name</Label>
            <Input
              id="budget-name"
              onChange={(event) => updateForm({ name: event.target.value })}
              value={form.name}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="budget-limit">Monthly cap</Label>
              <Input
                id="budget-limit"
                inputMode="decimal"
                onChange={(event) =>
                  updateForm({ monthlyLimit: event.target.value })
                }
                placeholder="1000"
                value={form.monthlyLimit}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="budget-currency">Currency</Label>
              <Select
                id="budget-currency"
                onChange={(event) => updateForm({ currency: event.target.value })}
                value={form.currency}
              >
                {CURRENCY_OPTIONS.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="budget-scope">Scope</Label>
            <Select
              id="budget-scope"
              onChange={(event) =>
                updateForm({
                  scope: event.target.value as BudgetScope,
                  sourceId:
                    event.target.value === "source"
                      ? form.sourceId || activeSources[0]?.id || ""
                      : "",
                })
              }
              value={form.scope}
            >
              <option value="total">Total spending</option>
              <option value="source">Single source</option>
            </Select>
          </div>

          {form.scope === "source" ? (
            <div className="space-y-2">
              <Label htmlFor="budget-source">Source</Label>
              <Select
                id="budget-source"
                onChange={(event) => updateForm({ sourceId: event.target.value })}
                value={form.sourceId}
              >
                <option value="">Select source</option>
                {activeSources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.name} ({source.currency})
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="budget-cover-mode">Cover impact</Label>
            <Select
              id="budget-cover-mode"
              onChange={(event) =>
                updateForm({
                  coverMode: event.target.value as BudgetCoverMode,
                })
              }
              value={form.coverMode}
            >
              <option value="full-paid">Full amount paid</option>
              <option value="my-share">My share only</option>
            </Select>
          </div>

          <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
            <input
              checked={form.archived}
              className="h-4 w-4"
              onChange={(event) => updateForm({ archived: event.target.checked })}
              type="checkbox"
            />
            Archived
          </label>

          <Button className="w-full" disabled={!canSave} type="submit">
            {editingId ? (
              <Save aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Plus aria-hidden="true" className="h-4 w-4" />
            )}
            {editingId ? "Save budget" : "Add budget"}
          </Button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Active budgets</p>
            <p className="mt-1 text-2xl font-semibold">
              {activeBudgetSummaries.length}
            </p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Primary remaining</p>
            <p
              className={cn(
                "mt-1 text-2xl font-semibold",
                primaryCurrencyRemaining < 0 && "text-destructive",
              )}
            >
              {formatMoney(primaryCurrencyRemaining, settings.primaryCurrency)}
            </p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Days left</p>
            <p className="mt-1 text-2xl font-semibold">
              {activeBudgetSummaries[0]?.summary.daysRemaining ?? 0}
            </p>
          </div>
        </div>

        {sortedBudgets.length > 0 ? (
          <div className="grid gap-3">
            {sortedBudgets.map((budget) => {
              const summary = computeBudgetPeriod({
                budget,
                coverExpenses,
                coverParticipants,
                month: currentMonth,
                transactions,
              });
              const source = sources.find((item) => item.id === budget.sourceId);
              const overBudget = summary.remaining < 0;

              return (
                <Card
                  className={cn(budget.archived && "opacity-70")}
                  key={budget.id}
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle>{budget.name}</CardTitle>
                        <CardDescription>
                          {budget.scope === "source"
                            ? source?.name ?? "Missing source"
                            : "Total spending"}{" "}
                          · {summary.monthStart} to {summary.monthEnd}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {budget.archived ? (
                          <Badge>
                            <Archive aria-hidden="true" className="mr-1 h-3 w-3" />
                            Archived
                          </Badge>
                        ) : null}
                        <Badge>
                          {budget.coverMode === "full-paid"
                            ? "Full paid"
                            : "My share"}
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Spent</p>
                        <p className="text-sm font-medium">
                          {formatMoney(summary.spent, budget.currency)}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Cap</p>
                        <p className="text-sm font-medium">
                          {formatMoney(summary.limit, budget.currency)}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Remaining</p>
                        <p
                          className={cn(
                            "text-sm font-medium",
                            overBudget && "text-destructive",
                          )}
                        >
                          {formatMoney(summary.remaining, budget.currency)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="h-3 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full bg-primary",
                            overBudget && "bg-destructive",
                          )}
                          style={{ width: percentWidth(summary.percentUsed) }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span>{summary.percentUsed}% used</span>
                        <span>{summary.daysRemaining} days left</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => {
                          setEditingId(budget.id);
                          setForm(budgetToForm(budget));
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Edit3 aria-hidden="true" className="h-4 w-4" />
                        Edit
                      </Button>
                      <Button
                        onClick={() => deleteBudget(budget.id)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No budget" />
        )}
      </section>
    </div>
  );
}
