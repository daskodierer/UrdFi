import { currencyDecimals } from "@/lib/currency";
import type {
  Budget,
  CoverExpense,
  CoverParticipant,
  Transaction,
} from "@/lib/finance/types";

export type BudgetPeriodSummary = {
  daysElapsed: number;
  daysRemaining: number;
  limit: number;
  monthEnd: string;
  monthStart: string;
  percentUsed: number;
  remaining: number;
  spent: number;
};

function roundMoney(value: number, decimals = 2) {
  const factor = 10 ** decimals;

  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function toDateKey(date: Date) {
  const copy = new Date(date);
  copy.setMinutes(copy.getMinutes() - copy.getTimezoneOffset());

  return copy.toISOString().slice(0, 10);
}

export function getCalendarMonthBounds(month: Date) {
  const start = new Date(month.getFullYear(), month.getMonth(), 1);
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 0);

  return {
    end,
    start,
    endKey: toDateKey(end),
    startKey: toDateKey(start),
  };
}

function clampDateToMonth(today: Date, start: Date, end: Date) {
  if (today < start) {
    return start;
  }

  if (today > end) {
    return end;
  }

  return today;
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

function transactionMatchesBudget(transaction: Transaction, budget: Budget) {
  if (transaction.currency !== budget.currency) {
    return false;
  }

  if (budget.scope === "source" && transaction.sourceId !== budget.sourceId) {
    return false;
  }

  return true;
}

export function computeBudgetPeriod(input: {
  budget: Budget;
  coverExpenses?: CoverExpense[];
  coverParticipants?: CoverParticipant[];
  month: Date;
  today?: Date;
  transactions: Transaction[];
}): BudgetPeriodSummary {
  const { end, endKey, start, startKey } = getCalendarMonthBounds(input.month);
  const today = clampDateToMonth(input.today ?? new Date(), start, end);
  const daysElapsed = today.getDate();
  const daysRemaining = Math.max(end.getDate() - daysElapsed, 0);
  const spent = input.transactions.reduce((sum, transaction) => {
    const transactionDate = transaction.date.slice(0, 10);

    if (transactionDate < startKey || transactionDate > endKey) {
      return sum;
    }

    if (!transactionMatchesBudget(transaction, input.budget)) {
      return sum;
    }

    if (transaction.type === "refund") {
      return sum - transaction.amount;
    }

    if (transaction.type !== "expense") {
      return sum;
    }

    const coverShare =
      input.budget.coverMode === "my-share"
        ? getMyCoverShare({
            coverExpenses: input.coverExpenses ?? [],
            coverParticipants: input.coverParticipants ?? [],
            transactionId: transaction.id,
          })
        : undefined;

    return sum + (coverShare ?? transaction.amount);
  }, 0);
  const decimals = currencyDecimals(input.budget.currency);
  const roundedSpent = roundMoney(Math.max(spent, 0), decimals);
  const limit = roundMoney(input.budget.monthlyLimit, decimals);

  return {
    daysElapsed,
    daysRemaining,
    limit,
    monthEnd: endKey,
    monthStart: startKey,
    // percentUsed is a ratio, not currency; keep 2 decimals regardless.
    percentUsed:
      limit > 0 ? Math.min(roundMoney((roundedSpent / limit) * 100, 2), 999) : 0,
    remaining: roundMoney(limit - roundedSpent, decimals),
    spent: roundedSpent,
  };
}
