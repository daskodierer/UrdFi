export type SourceType =
  | "cash"
  | "bank"
  | "credit-card"
  | "e-wallet"
  | "other";

export type TransactionType =
  | "expense"
  | "income"
  | "transfer"
  | "refund"
  | "correction"
  | "upcoming"
  | "recurring";

export type ThemeMode = "light" | "dark" | "system";

export type SourceIcon =
  | "wallet"
  | "landmark"
  | "credit-card"
  | "smartphone"
  | "piggy-bank"
  | "banknote";

export type CategoryIcon =
  | "utensils"
  | "home"
  | "car"
  | "shopping-bag"
  | "heart-pulse"
  | "film"
  | "plane"
  | "book-open"
  | "receipt"
  | "circle-dollar-sign";

export interface Source {
  id: string;
  name: string;
  type: SourceType;
  currency: string;
  openingBalance: number;
  creditLimit: number | null;
  color: string;
  icon: SourceIcon;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  icon: CategoryIcon;
  color: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  sourceId: string;
  destinationSourceId?: string;
  amount: number;
  destinationAmount?: number;
  currency: string;
  categoryId?: string;
  title: string;
  date: string;
  notes?: string;
  tags: string[];
  photos: TransactionPhoto[];
  learnedRuleId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionPhoto {
  id: string;
  name: string;
  dataUrl: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface CategoryRule {
  id: string;
  matchText: string;
  categoryId: string;
  useCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceSettings {
  primaryCurrency: string;
  themeMode: ThemeMode;
  accentColor: string;
  firstRunComplete: boolean;
  receiptOcrApiKey: string;
  receiptOcrModel: string;
}

export interface FinanceSnapshot {
  settings: FinanceSettings;
  sources: Source[];
  categories: Category[];
  transactions: Transaction[];
  categoryRules: CategoryRule[];
}

export type SourceInput = Omit<
  Source,
  "id" | "createdAt" | "updatedAt"
>;

export type CategoryInput = Omit<
  Category,
  "id" | "createdAt" | "updatedAt"
>;

export type TransactionInput = Omit<
  Transaction,
  "id" | "createdAt" | "updatedAt" | "learnedRuleId"
>;

export type TransactionPatch = Partial<
  Omit<TransactionInput, "photos" | "tags">
> & {
  photos?: TransactionPhoto[];
  tags?: string[];
};
