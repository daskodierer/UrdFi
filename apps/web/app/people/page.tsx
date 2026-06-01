"use client";

import { Users } from "lucide-react";

import { EmptyState } from "@/components/empty-state";

export default function PeoplePage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Users aria-hidden="true" className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-3xl font-semibold">People</h1>
          <p className="mt-2 text-sm text-muted-foreground">No people</p>
        </div>
      </div>
      <EmptyState title="No people" />
    </div>
  );
}

