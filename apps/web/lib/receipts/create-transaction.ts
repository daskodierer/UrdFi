import type { TransactionInput, TransactionPhoto } from "@/lib/finance/types";
import type { ReceiptScanResult } from "@/lib/receipts/schema";
import { formatShareDetailsText } from "@/lib/receipts/share-text";

export function createTransactionFromReceipt(input: {
  categoryId?: string;
  date: string;
  photos?: TransactionPhoto[];
  scan: ReceiptScanResult;
  sourceId: string;
  tags?: string[];
}): TransactionInput {
  return {
    amount: input.scan.totalPaid,
    categoryId: input.categoryId,
    currency: input.scan.currency,
    date: input.date,
    notes: formatShareDetailsText(input.scan),
    photos: input.photos ?? [],
    sourceId: input.sourceId,
    tags: input.tags ?? ["receipt"],
    title: input.scan.merchant ?? "Receipt",
    type: "expense",
  };
}
