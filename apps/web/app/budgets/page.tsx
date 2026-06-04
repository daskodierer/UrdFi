"use client";

import { Archive, Edit3, PiggyBank, Plus, Save, Trash2, X } from "lucide-react";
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
import {
  computeCategorySpendAnalysis,
  type CategorySpendAnalysis,
} from "@/lib/budgets/category-analysis";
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

function decisionCopy(decision: CategorySpendAnalysis["decision"]) {
  if (decision === "yes") {
    return "Yes";
  }

  if (decision === "tight") {
    return "Tight";
  }

  return "No";
}

function CategoryPaceChart({
  analysis,
  currency,
}: {
  analysis: CategorySpendAnalysis;
  currency: string;
}) {
  const width = 640;
  const height = 220;
  const padding = { bottom: 28, left: 56, right: 16, top: 14 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(
    1,
    ...analysis.days.flatMap((day) => [day.spend, day.paceTarget]),
  );
  const x = (index: number) =>
    padding.left +
    (analysis.days.length <= 1
      ? innerWidth / 2
      : (index / (analysis.days.length - 1)) * innerWidth);
  const y = (value: number) =>
    padding.top + innerHeight - (value / maxValue) * innerHeight;
  const remainingStartIndex = analysis.days.findIndex(
    (day) => day.inRemainingWindow,
  );
  const remainingX =
    remainingStartIndex >= 0 ? x(remainingStartIndex) : width - padding.right;
  const spendPoints = analysis.days
    .map((day, index) => `${x(index)},${y(day.spend)}`)
    .join(" ");
  const paceY = y(analysis.days[0]?.paceTarget ?? 0);

  return (
    <svg
      aria-label="Category daily spend against remaining pace"
      height={height}
      role="img"
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
    >
      <rect
        className="fill-primary/10"
        height={innerHeight}
        width={Math.max(width - padding.right - remainingX, 0)}
        x={remainingX}
        y={padding.top}
      />
      <line
        className="stroke-border"
        x1={padding.left}
        x2={width - padding.right}
        y1={y(0)}
        y2={y(0)}
      />
      <line
        stroke="hsl(var(--muted-foreground))"
        strokeDasharray="6 5"
        x1={padding.left}
        x2={width - padding.right}
        y1={paceY}
        y2={paceY}
      />
      <polyline
        fill="none"
        points={spendPoints}
        stroke="hsl(var(--primary))"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.5}
      />
      <text
        className="fill-muted-foreground text-[10px]"
        dominantBaseline="middle"
        textAnchor="end"
        x={padding.left - 8}
        y={y(0)}
      >
        {formatMoney(0, currency)}
      </text>
      <text
        className="fill-muted-foreground text-[10px]"
        dominantBaseline="middle"
        textAnchor="end"
        x={padding.left - 8}
        y={y(maxValue)}
      >
        {formatMoney(maxValue, currency)}
      </text>
      <text
        className="fill-muted-foreground text-[10px]"
        textAnchor="start"
        x={padding.left}
        y={height - 8}
      >
        1
      </text>
      <text
        className="fill-muted-foreground text-[10px]"
        textAnchor="end"
        x={width - padding.right}
        y={height - 8}
      >
        {analysis.days.at(-1)?.dayOfMonth ?? ""}
      </text>
    </svg>
  );
}

export default function BudgetsPage() {
  const {
    addBudget,
    budgets,
    categories,
    coverExpenses,
    coverParticipants,
    deleteBudget,
    settings,
    sources,
    transactions,
    updateBudget,
  } = useFinance();
  const activeSources = sources.filter((source) => !source.archived);
  const activeCategories = categories.filter((category) => !category.archived);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BudgetFormState>({
    ...EMPTY_FORM,
    currency: settings.primaryCurrency,
  });
  const [analysisBudgetId, setAnalysisBudgetId] = useState("");
  const [analysisCategoryId, setAnalysisCategoryId] = useState("");
  const [plannedCategorySpend, setPlannedCategorySpend] = useState("0");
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
  const selectedAnalysisBudget =
    budgets.find((budget) => budget.id === analysisBudgetId) ??
    activeBudgetSummaries[0]?.budget ??
    budgets[0];
  const selectedAnalysisCategoryId =
    analysisCategoryId || activeCategories[0]?.id || "";
  const selectedAnalysisCategory = categories.find(
    (category) => category.id === selectedAnalysisCategoryId,
  );
  const categoryAnalysis =
    selectedAnalysisBudget && selectedAnalysisCategoryId
      ? computeCategorySpendAnalysis({
          budget: selectedAnalysisBudget,
          categoryId: selectedAnalysisCategoryId,
          coverExpenses,
          coverParticipants,
          month: currentMonth,
          plannedSpend: parseAmount(plannedCategorySpend),
          transactions,
        })
      : null;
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
            <Button
              onClick={resetForm}
              size="sm"
              type="button"
              variant="outline"
            >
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
                onChange={(event) =>
                  updateForm({ currency: event.target.value })
                }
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
                onChange={(event) =>
                  updateForm({ sourceId: event.target.value })
                }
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
              onChange={(event) =>
                updateForm({ archived: event.target.checked })
              }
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
          <>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle>Can I still spend?</CardTitle>
                    <CardDescription>
                      Category check against remaining monthly budget pace.
                    </CardDescription>
                  </div>
                  {categoryAnalysis ? (
                    <Badge
                      className={cn(
                        categoryAnalysis.decision === "no" &&
                          "bg-destructive text-destructive-foreground",
                        categoryAnalysis.decision === "yes" &&
                          "bg-primary text-primary-foreground",
                      )}
                    >
                      {decisionCopy(categoryAnalysis.decision)}
                    </Badge>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="analysis-budget">Budget</Label>
                    <Select
                      id="analysis-budget"
                      onChange={(event) =>
                        setAnalysisBudgetId(event.target.value)
                      }
                      value={selectedAnalysisBudget?.id ?? ""}
                    >
                      {budgets.map((budget) => (
                        <option key={budget.id} value={budget.id}>
                          {budget.name} ({budget.currency})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="analysis-category">Category</Label>
                    <Select
                      id="analysis-category"
                      onChange={(event) =>
                        setAnalysisCategoryId(event.target.value)
                      }
                      value={selectedAnalysisCategoryId}
                    >
                      {activeCategories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="analysis-planned-spend">Spend amount</Label>
                    <Input
                      id="analysis-planned-spend"
                      inputMode="decimal"
                      onChange={(event) =>
                        setPlannedCategorySpend(event.target.value)
                      }
                      value={plannedCategorySpend}
                    />
                  </div>
                </div>

                {categoryAnalysis && selectedAnalysisBudget ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-4">
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">
                          Category spent
                        </p>
                        <p className="text-sm font-medium">
                          {formatMoney(
                            categoryAnalysis.categorySpent,
                            selectedAnalysisBudget.currency,
                          )}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">
                          Budget remaining
                        </p>
                        <p className="text-sm font-medium">
                          {formatMoney(
                            categoryAnalysis.monthlyBudgetRemaining,
                            selectedAnalysisBudget.currency,
                          )}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">
                          After this spend
                        </p>
                        <p
                          className={cn(
                            "text-sm font-medium",
                            categoryAnalysis.remainingAfterPlanned < 0 &&
                              "text-destructive",
                          )}
                        >
                          {formatMoney(
                            categoryAnalysis.remainingAfterPlanned,
                            selectedAnalysisBudget.currency,
                          )}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">
                          Rest-of-month pace
                        </p>
                        <p className="text-sm font-medium">
                          {formatMoney(
                            categoryAnalysis.afterPlannedDailyAllowance,
                            selectedAnalysisBudget.currency,
                          )}
                          /day
                        </p>
                      </div>
                    </div>

                    <div className="rounded-md border p-3">
                      <CategoryPaceChart
                        analysis={categoryAnalysis}
                        currency={selectedAnalysisBudget.currency}
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <span className="h-2 w-5 rounded-full bg-primary" />
                          Daily {selectedAnalysisCategory?.name ?? "category"}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="h-px w-5 border-t border-dashed border-muted-foreground" />
                          Remaining pace target
                        </span>
                        <span>Shaded area = days left this month.</span>
                      </div>
                    </div>

                    <p className="text-sm text-muted-foreground">
                      Recent pace projects{" "}
                      {formatMoney(
                        categoryAnalysis.projectedRestSpend,
                        selectedAnalysisBudget.currency,
                      )}{" "}
                      more this month across {categoryAnalysis.daysRemaining}{" "}
                      days.
                    </p>
                  </>
                ) : (
                  <EmptyState
                    className="min-h-36"
                    title="Add a budget and category first"
                  />
                )}
              </CardContent>
            </Card>

            <div className="grid gap-3">
              {sortedBudgets.map((budget) => {
                const summary = computeBudgetPeriod({
                  budget,
                  coverExpenses,
                  coverParticipants,
                  month: currentMonth,
                  transactions,
                });
                const source = sources.find(
                  (item) => item.id === budget.sourceId,
                );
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
                              ? (source?.name ?? "Missing source")
                              : "Total spending"}{" "}
                            · {summary.monthStart} to {summary.monthEnd}
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {budget.archived ? (
                            <Badge>
                              <Archive
                                aria-hidden="true"
                                className="mr-1 h-3 w-3"
                              />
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
                          <p className="text-xs text-muted-foreground">
                            Remaining
                          </p>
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
          </>
        ) : (
          <EmptyState title="No budget" />
        )}
      </section>
    </div>
  );
}
