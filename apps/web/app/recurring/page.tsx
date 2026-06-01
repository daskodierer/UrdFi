"use client";

import { Repeat } from "lucide-react";

import { EmptyState } from "@/components/empty-state";

export default function RecurringPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Repeat aria-hidden="true" className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-3xl font-semibold">Recurring</h1>
          <p className="mt-2 text-sm text-muted-foreground">No recurring rules</p>
        </div>
      </div>
      <EmptyState title="No recurring rules" />
    </div>
  );
}

