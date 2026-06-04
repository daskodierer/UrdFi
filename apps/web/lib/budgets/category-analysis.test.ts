import { describe, expect, test } from "bun:test";

import { computeCategorySpendAnalysis } from "@/lib/budgets/category-analysis";
import type { Budget, Transaction } from "@/lib/finance/types";

const budget: Budget = {
  archived: false,
  coverMode: "full-paid",
  createdAt: "2026-06-01T00:00:00.000Z",
  currency: "USD",
  id: "budget_1",
  monthlyLimit: 300,
  name: "Monthly",
  scope: "total",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

function expense(input: {
  amount: number;
  categoryId: string;
  date: string;
}): Transaction {
  return {
    amount: input.amount,
    categoryId: input.categoryId,
    createdAt: `${input.date}T00:00:00.000Z`,
    currency: "USD",
    date: input.date,
    id: `txn_${input.date}_${input.amount}`,
    photos: [],
    sourceId: "source_1",
    tags: [],
    title: "Food",
    type: "expense",
    updatedAt: `${input.date}T00:00:00.000Z`,
  };
}

describe("computeCategorySpendAnalysis", () => {
  test("approves planned category spend when budget pace still fits", () => {
    const analysis = computeCategorySpendAnalysis({
      budget,
      categoryId: "food",
      month: new Date(2026, 5, 1),
      plannedSpend: 20,
      today: new Date(2026, 5, 10),
      transactions: [
        expense({ amount: 10, categoryId: "food", date: "2026-06-02" }),
        expense({ amount: 20, categoryId: "food", date: "2026-06-08" }),
        expense({ amount: 30, categoryId: "rent", date: "2026-06-08" }),
      ],
    });

    expect(analysis.decision).toBe("yes");
    expect(analysis.categorySpent).toBe(30);
    expect(analysis.monthlyBudgetRemaining).toBe(240);
    expect(analysis.remainingAfterPlanned).toBe(220);
    expect(analysis.days.filter((day) => day.inRemainingWindow).length).toBe(
      20,
    );
  });

  test("marks spend tight when it fits today but breaks recent pace", () => {
    const analysis = computeCategorySpendAnalysis({
      budget,
      categoryId: "food",
      historyDays: 3,
      month: new Date(2026, 5, 1),
      plannedSpend: 20,
      today: new Date(2026, 5, 10),
      transactions: [
        expense({ amount: 120, categoryId: "food", date: "2026-06-08" }),
        expense({ amount: 120, categoryId: "food", date: "2026-06-09" }),
      ],
    });

    expect(analysis.decision).toBe("tight");
    expect(analysis.monthlyBudgetRemaining).toBe(60);
    expect(analysis.projectedRestSpend).toBe(1600);
  });

  test("rejects planned category spend above remaining budget", () => {
    const analysis = computeCategorySpendAnalysis({
      budget,
      categoryId: "food",
      month: new Date(2026, 5, 1),
      plannedSpend: 100,
      today: new Date(2026, 5, 10),
      transactions: [
        expense({ amount: 250, categoryId: "food", date: "2026-06-02" }),
      ],
    });

    expect(analysis.decision).toBe("no");
    expect(analysis.monthlyBudgetRemaining).toBe(50);
    expect(analysis.remainingAfterPlanned).toBe(-50);
  });
});
