"use client";

import { ReceiptText } from "lucide-react";

import { EmptyState } from "@/components/empty-state";

export default function TransactionsPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ReceiptText aria-hidden="true" className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-3xl font-semibold">Transactions</h1>
          <p className="mt-2 text-sm text-muted-foreground">No transactions</p>
        </div>
      </div>
      <EmptyState title="No transactions" />
    </div>
  );
}

