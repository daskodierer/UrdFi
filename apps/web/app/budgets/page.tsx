"use client";

import { PiggyBank } from "lucide-react";

import { EmptyState } from "@/components/empty-state";

export default function BudgetsPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <PiggyBank aria-hidden="true" className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-3xl font-semibold">Budgets</h1>
          <p className="mt-2 text-sm text-muted-foreground">No budget</p>
        </div>
      </div>
      <EmptyState title="No budget" />
    </div>
  );
}

