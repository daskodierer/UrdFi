import { CATEGORY_COLORS, SOURCE_COLORS } from "@/lib/colors";
import type {
  Category,
  CategoryIcon,
  FinanceSettings,
  SourceIcon,
  SourceType,
} from "@/lib/finance/types";
import { createId, nowIso } from "@/lib/id";
import {
  DEFAULT_GEMINI_API_KEY,
  DEFAULT_RECEIPT_OCR_MODEL,
} from "@/lib/receipts/ocr-config";

export const DEFAULT_SETTINGS: FinanceSettings = {
  accentColor: "#0f766e",
  appLock: null,
  autoBackup: null,
  firstRunComplete: false,
  primaryCurrency: "USD",
  receiptOcrApiKey: DEFAULT_GEMINI_API_KEY,
  receiptOcrModel: DEFAULT_RECEIPT_OCR_MODEL,
  themeMode: "system",
};

export const SOURCE_TYPE_OPTIONS: Array<{
  label: string;
  value: SourceType;
}> = [
  { label: "Cash", value: "cash" },
  { label: "Bank", value: "bank" },
  { label: "Credit card", value: "credit-card" },
  { label: "E-wallet", value: "e-wallet" },
  { label: "Other", value: "other" },
];

export const SOURCE_ICON_OPTIONS: Array<{
  label: string;
  value: SourceIcon;
}> = [
  { label: "Wallet", value: "wallet" },
  { label: "Bank", value: "landmark" },
  { label: "Card", value: "credit-card" },
  { label: "Phone", value: "smartphone" },
  { label: "Savings", value: "piggy-bank" },
  { label: "Cash", value: "banknote" },
];

export const CATEGORY_ICON_OPTIONS: Array<{
  label: string;
  value: CategoryIcon;
}> = [
  { label: "Food", value: "utensils" },
  { label: "Home", value: "home" },
  { label: "Transport", value: "car" },
  { label: "Shopping", value: "shopping-bag" },
  { label: "Health", value: "heart-pulse" },
  { label: "Fun", value: "film" },
  { label: "Travel", value: "plane" },
  { label: "Learning", value: "book-open" },
  { label: "Bills", value: "receipt" },
  { label: "Income", value: "circle-dollar-sign" },
];

const STARTER_CATEGORY_DATA: Array<{
  name: string;
  icon: CategoryIcon;
  color: string;
}> = [
  { name: "Food", icon: "utensils", color: CATEGORY_COLORS[0] },
  { name: "Home", icon: "home", color: CATEGORY_COLORS[1] },
  { name: "Transport", icon: "car", color: CATEGORY_COLORS[2] },
  { name: "Shopping", icon: "shopping-bag", color: CATEGORY_COLORS[3] },
  { name: "Health", icon: "heart-pulse", color: CATEGORY_COLORS[4] },
  { name: "Fun", icon: "film", color: CATEGORY_COLORS[5] },
  { name: "Travel", icon: "plane", color: CATEGORY_COLORS[6] },
  { name: "Income", icon: "circle-dollar-sign", color: SOURCE_COLORS[0] },
];

export function createStarterCategories(): Category[] {
  const timestamp = nowIso();

  return STARTER_CATEGORY_DATA.map((category) => ({
    ...category,
    archived: false,
    createdAt: timestamp,
    id: createId("cat"),
    updatedAt: timestamp,
  }));
}
