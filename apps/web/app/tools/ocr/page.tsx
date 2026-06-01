"use client";

import { ScanText } from "lucide-react";

import { EmptyState } from "@/components/empty-state";

export default function OcrToolPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ScanText aria-hidden="true" className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-3xl font-semibold">Receipt scan</h1>
          <p className="mt-2 text-sm text-muted-foreground">No scan loaded</p>
        </div>
      </div>
      <EmptyState title="No scan loaded" />
    </div>
  );
}

