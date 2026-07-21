import { currencyDecimals } from "@/lib/currency";
import type {
  Budget,
  CoverExpense,
  CoverParticipant,
  Transaction,
} from "@/lib/finance/types";
import {
  computeBudgetPeriod,
  getCalendarMonthBounds,
} from "@/lib/budgets/math";

export type CategorySpendDecision = "no" | "tight" | "yes";

export type CategorySpendAnalysis = {
  afterPlannedDailyAllowance: number;
  categorySpent: number;
  decision: CategorySpendDecision;
  days: Array<{
    dateKey: string;
    dayOfMonth: number;
    inRemainingWindow: boolean;
    paceTarget: number;
    spend: number;
  }>;
  daysRemaining: number;
  monthlyBudgetRemaining: number;
  plannedSpend: number;
  projectedRestSpend: number;
  recentDailyPace: number;
  remainingAfterPlanned: number;
};

function roundMoney(value: number, decimals = 2) {
  const factor = 10 ** decimals;

  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function positive(value: number) {
  return Number.isFinite(value) ? Math.max(value, 0) : 0;
}

function toDateKey(date: Date) {
  const copy = new Date(date);
  copy.setMinutes(copy.getMinutes() - copy.getTimezoneOffset());

  return copy.toISOString().slice(0, 10);
}

function getMyCoverShare(input: {
  coverExpenses: CoverExpense[];
  coverParticipants: CoverParticipant[];
  transactionId: string;
}) {
  const cover = input.coverExpenses.find(
    (item) => item.transactionId === input.transactionId,
  );

  if (!cover) {
    return undefined;
  }

  return input.coverParticipants
    .filter(
      (participant) =>
        participant.coverExpenseId === cover.id && participant.isMe,
    )
    .reduce((sum, participant) => sum + participant.shareAmount, 0);
}

function transactionSpendAmount(input: {
  budget: Budget;
  coverExpenses: CoverExpense[];
  coverParticipants: CoverParticipant[];
  transaction: Transaction;
}) {
  const { budget, transaction } = input;

  if (transaction.currency !== budget.currency) {
    return 0;
  }

  if (budget.scope === "source" && transaction.sourceId !== budget.sourceId) {
    return 0;
  }

  if (transaction.type === "refund") {
    return -transaction.amount;
  }

  if (transaction.type !== "expense") {
    return 0;
  }

  if (budget.coverMode === "my-share") {
    return (
      getMyCoverShare({
        coverExpenses: input.coverExpenses,
        coverParticipants: input.coverParticipants,
        transactionId: transaction.id,
      }) ?? transaction.amount
    );
  }

  return transaction.amount;
}

export function computeCategorySpendAnalysis(input: {
  budget: Budget;
  categoryId: string;
  coverExpenses?: CoverExpense[];
  coverParticipants?: CoverParticipant[];
  historyDays?: number;
  month: Date;
  plannedSpend: number;
  today?: Date;
  transactions: Transaction[];
}): CategorySpendAnalysis {
  const coverExpenses = input.coverExpenses ?? [];
  const coverParticipants = input.coverParticipants ?? [];
  const decimals = currencyDecimals(input.budget.currency);
  const money = (value: number) => roundMoney(value, decimals);
  const { end, endKey, start, startKey } = getCalendarMonthBounds(input.month);
  const today = input.today ?? new Date();
  const clampedToday = today < start ? start : today > end ? end : today;
  const todayKey = toDateKey(clampedToday);
  const daysInMonth = end.getDate();
  const todayIndex = clampedToday.getDate() - 1;
  const dailySpend = Array.from({ length: daysInMonth }, () => 0);

  for (const transaction of input.transactions) {
    const transactionDate = transaction.date.slice(0, 10);

    if (
      transactionDate < startKey ||
      transactionDate > endKey ||
      transaction.categoryId !== input.categoryId
    ) {
      continue;
    }

    const day = Number(transactionDate.slice(8, 10));

    if (!Number.isInteger(day) || day < 1 || day > daysInMonth) {
      continue;
    }

    dailySpend[day - 1] = money(
      dailySpend[day - 1] +
        transactionSpendAmount({
          budget: input.budget,
          coverExpenses,
          coverParticipants,
          transaction,
        }),
    );
  }

  const categorySpent = money(
    Math.max(
      dailySpend.reduce((sum, amount) => sum + amount, 0),
      0,
    ),
  );
  const budgetSummary = computeBudgetPeriod({
    budget: input.budget,
    coverExpenses,
    coverParticipants,
    month: input.month,
    today: clampedToday,
    transactions: input.transactions,
  });
  const plannedSpend = money(positive(input.plannedSpend));
  const monthlyBudgetRemaining = budgetSummary.remaining;
  const remainingAfterPlanned = money(monthlyBudgetRemaining - plannedSpend);
  const daysRemaining = budgetSummary.daysRemaining;
  const historyDays = Math.max(Math.floor(input.historyDays ?? 7), 1);
  const historyStart = Math.max(0, todayIndex - historyDays + 1);
  const historyWindow = dailySpend.slice(historyStart, todayIndex + 1);
  const recentDailyPace = money(
    historyWindow.reduce((sum, amount) => sum + amount, 0) /
      Math.max(historyWindow.length, 1),
  );
  const projectedRestSpend = money(recentDailyPace * daysRemaining);
  const afterPlannedDailyAllowance = money(
    daysRemaining > 0
      ? remainingAfterPlanned / daysRemaining
      : remainingAfterPlanned,
  );
  const paceTarget = money(
    daysRemaining > 0
      ? monthlyBudgetRemaining / daysRemaining
      : monthlyBudgetRemaining,
  );
  const decision: CategorySpendDecision =
    plannedSpend > monthlyBudgetRemaining
      ? "no"
      : remainingAfterPlanned >= projectedRestSpend
        ? "yes"
        : "tight";
  const days = dailySpend.map((spend, index) => {
    const date = new Date(start);

    date.setDate(index + 1);

    return {
      dateKey: toDateKey(date),
      dayOfMonth: index + 1,
      inRemainingWindow: toDateKey(date) > todayKey,
      paceTarget,
      spend: money(Math.max(spend, 0)),
    };
  });

  return {
    afterPlannedDailyAllowance,
    categorySpent,
    days,
    daysRemaining,
    decision,
    monthlyBudgetRemaining,
    plannedSpend,
    projectedRestSpend,
    recentDailyPace,
    remainingAfterPlanned,
  };
}
