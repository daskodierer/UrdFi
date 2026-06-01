import type { Source, Transaction } from "@/lib/finance/types";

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
  const year = month.getFullYear();
  const monthIndex = month.getMonth();

  const summary = transactions.reduce(
    (summary, transaction) => {
      const date = new Date(transaction.date);

      if (date.getFullYear() !== year || date.getMonth() !== monthIndex) {
        return summary;
      }

      if (transaction.type === "expense") {
        summary.expense += transaction.amount;
      }

      if (transaction.type === "income" || transaction.type === "refund") {
        summary.income += transaction.amount;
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
