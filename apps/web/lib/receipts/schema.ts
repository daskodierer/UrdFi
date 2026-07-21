export type ReceiptSplitMode = "equal" | "share" | "fixed";

export type ReceiptWarningCode =
  | "unassigned-item"
  | "fixed-split-exceeds-item"
  | "zero-split-weight"
  | "rounding-adjustment"
  | "totals-mismatch";

export interface ReceiptSplitAssignment {
  personName: string;
  mode: ReceiptSplitMode;
  value: number;
  finalShare: number;
}

export interface ReceiptItem {
  id: string;
  receiptTag?: string;
  name: string;
  quantity: number;
  grossLineTotal: number;
  lineDiscount: number;
  assignments: ReceiptSplitAssignment[];
}

export interface ReceiptSummary {
  tag: string;
  merchant: string;
  date?: string;
  time?: string;
  grandTotal: number;
}

export interface ReceiptScanResult {
  currency: string;
  merchant?: string;
  date?: string;
  time?: string;
  totalPaid: number;
  subtotal?: number;
  tax?: number;
  serviceCharge?: number;
  fees?: number;
  globalDiscount?: number;
  receipts: ReceiptSummary[];
  items: ReceiptItem[];
  memberTotals: Array<{ personName: string; totalDue: number }>;
  rawTextExport?: string;
  warnings?: ReceiptWarning[];
}

export interface ReceiptWarning {
  code: ReceiptWarningCode;
  itemId?: string;
  message: string;
}

export interface ReceiptImage {
  id: string;
  scanId: string;
  name: string;
  dataUrl: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface ReceiptScan {
  id: string;
  parserVersion: number;
  result: ReceiptScanResult;
  rawModelResponse?: unknown;
  transactionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptSplitInput {
  currency: string;
  merchant?: string;
  date?: string;
  time?: string;
  subtotal?: number;
  tax?: number;
  serviceCharge?: number;
  fees?: number;
  globalDiscount?: number;
  receipts?: ReceiptSummary[];
  items: ReceiptItem[];
}
