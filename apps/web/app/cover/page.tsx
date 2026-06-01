"use client";

import { Split } from "lucide-react";

import { EmptyState } from "@/components/empty-state";

export default function CoverPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Split aria-hidden="true" className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-3xl font-semibold">Cover</h1>
          <p className="mt-2 text-sm text-muted-foreground">No open cover expenses</p>
        </div>
      </div>
      <EmptyState title="No open cover expenses" />
    </div>
  );
}

