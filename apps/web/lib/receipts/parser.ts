import { parseMoneyValue } from "@/lib/currency";
import { createId } from "@/lib/id";
import { computeReceiptSplit } from "@/lib/receipts/split-math";
import type {
  ReceiptItem,
  ReceiptSummary,
  ReceiptScanResult,
  ReceiptSplitAssignment,
} from "@/lib/receipts/schema";

export const RECEIPT_PARSER_VERSION = 1;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asNumber(value: unknown, fallback = 0) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }

  if (typeof value === "string") {
    return parseMoneyValue(value) ?? fallback;
  }

  return fallback;
}

// The model emits `null` for a field it could not read, which means "not
// printed" exactly like an omitted key. asNumber would fold it to 0 instead,
// and a 0 subtotal books the receipt at the tax amount.
function asOptionalNumber(value: unknown) {
  return (value ?? undefined) === undefined ? undefined : asNumber(value);
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function normalizeAssignment(value: unknown): ReceiptSplitAssignment {
  const record = asRecord(value);
  const mode = record.mode;

  return {
    finalShare: asNumber(record.finalShare),
    mode: mode === "share" || mode === "fixed" ? mode : "equal",
    personName: asString(record.personName) ?? asString(record.name) ?? "Me",
    value: asNumber(record.value, 1),
  };
}

function normalizeItem(value: unknown): ReceiptItem {
  const record = asRecord(value);
  const assignments = Array.isArray(record.assignments)
    ? record.assignments.map(normalizeAssignment)
    : [];

  return {
    assignments,
    grossLineTotal: asNumber(record.grossLineTotal ?? record.total),
    id: asString(record.id) ?? createId("item"),
    lineDiscount: asNumber(record.lineDiscount),
    name: asString(record.name) ?? "Item",
    quantity: asNumber(record.quantity, 1),
    receiptTag: asString(record.receiptTag),
  };
}

function normalizeReceiptSummary(
  value: unknown,
  index: number,
  merchant?: string,
): ReceiptSummary {
  const record = asRecord(value);

  return {
    date: asString(record.date),
    grandTotal: asNumber(record.grandTotal ?? record.total),
    merchant: asString(record.merchant) ?? merchant ?? "Receipt",
    tag: asString(record.tag) ?? `R${index + 1}`,
    time: asString(record.time),
  };
}

export function normalizeModelReceiptOutput(input: unknown): ReceiptScanResult {
  const record = asRecord(input);
  const items = Array.isArray(record.items) ? record.items.map(normalizeItem) : [];
  const currency = asString(record.currency) ?? "USD";
  const merchant = asString(record.merchant);
  const receipts = Array.isArray(record.receipts)
    ? record.receipts.map((receipt, index) =>
        normalizeReceiptSummary(receipt, index, merchant),
      )
    : [];
  const split = computeReceiptSplit({
    currency,
    date: asString(record.date),
    fees: asNumber(record.fees),
    globalDiscount: asNumber(record.globalDiscount),
    items,
    merchant,
    receipts,
    serviceCharge: asNumber(record.serviceCharge),
    subtotal: asOptionalNumber(record.subtotal),
    tax: asNumber(record.tax),
    time: asString(record.time),
  });

  return {
    ...split,
    rawTextExport:
      typeof record.rawTextExport === "string" ? record.rawTextExport : undefined,
  };
}
