import { isSameCalendarMonth } from "@/lib/finance/dates";
import type { Source, Transaction } from "@/lib/finance/types";

// A cover settlement is the income transaction created when someone repays
// money I fronted on a Cover. The matching cover expense is booked at the full
// amount I paid, so the repayment must NOT be counted as fresh income — it is a
// contra-expense (reimbursement). See summarizePeriod.
export function isCoverSettlement(transaction: Transaction): boolean {
  return (
    transaction.type === "income" &&
    transaction.tags.includes("cover") &&
    transaction.tags.includes("settlement")
  );
}

export function computeSourceBalance(
  source: Source,
  transactions: Transaction[],
) {
  return transactions.reduce((balance, transaction) => {
    if (transaction.type === "transfer") {
      if (transaction.sourceId === source.id) {
        return balance - transaction.amount;
      }

      if (transaction.destinationSourceId === source.id) {
        return balance + (transaction.destinationAmount ?? transaction.amount);
      }

      return balance;
    }

    if (transaction.sourceId !== source.id) {
      return balance;
    }

    if (transaction.type === "expense") {
      return balance - transaction.amount;
    }

    if (transaction.type === "income" || transaction.type === "refund") {
      return balance + transaction.amount;
    }

    if (transaction.type === "correction") {
      return balance + transaction.amount;
    }

    return balance;
  }, source.openingBalance);
}

export function summarizePeriod(transactions: Transaction[], month: Date) {
  const summary = transactions.reduce(
    (summary, transaction) => {
      if (!isSameCalendarMonth(transaction.date, month)) {
        return summary;
      }

      if (transaction.type === "expense") {
        summary.expense += transaction.amount;
      } else if (transaction.type === "refund") {
        // Money returned for a prior purchase reduces spend, not income.
        summary.expense -= transaction.amount;
      } else if (transaction.type === "income") {
        if (isCoverSettlement(transaction)) {
          // Reimbursement of money I fronted: contra-expense, not income.
          summary.expense -= transaction.amount;
        } else {
          summary.income += transaction.amount;
        }
      }

      return summary;
    },
    { expense: 0, income: 0, net: 0 },
  );

  return {
    ...summary,
    net: summary.income - summary.expense,
  };
}
