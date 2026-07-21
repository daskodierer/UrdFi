import type { ReceiptImage, ReceiptScan } from "@/lib/receipts/schema";

export type SourceType = "cash" | "bank" | "credit-card" | "e-wallet" | "other";

export type TransactionType =
  | "expense"
  | "income"
  | "transfer"
  | "refund"
  | "correction"
  | "upcoming"
  | "recurring";

export type ThemeMode = "light" | "dark" | "system";

export type AppLockKdfName = "PBKDF2";
export type AppLockKdfHash = "SHA-256";

export interface WebAuthnUnlockSettings {
  credentialId: string;
  createdAt: string;
  encryptedPassphrase: {
    ciphertext: string;
    iv: string;
  };
  prfSalt: string;
  updatedAt: string;
}

export interface AppLockSettings {
  createdAt: string;
  enabled: boolean;
  idleTimeoutMinutes: number;
  kdf: {
    hash: AppLockKdfHash;
    iterations: number;
    name: AppLockKdfName;
    salt: string;
  };
  keyCheck: {
    ciphertext: string;
    iv: string;
  };
  updatedAt: string;
  webAuthn?: WebAuthnUnlockSettings | null;
}

export interface AutoBackupSettings {
  enabled: boolean;
  // Absent on setups made before encrypted auto-backup existed; treated as
  // "plain" so those keep working until the folder is re-chosen.
  format?: "plain" | "encrypted";
  folderName: string;
  updatedAt: string;
}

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
  receiptScanId?: string;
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

export interface Person {
  id: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CoverSplitMode = "equal" | "amount" | "percent" | "shares";

export interface CoverExpense {
  id: string;
  transactionId: string;
  title: string;
  date: string;
  currency: string;
  totalAmount: number;
  reminderDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface CoverParticipant {
  id: string;
  coverExpenseId: string;
  personId?: string;
  personName: string;
  isMe: boolean;
  splitMode: CoverSplitMode;
  splitValue: number;
  shareAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CoverSettlement {
  id: string;
  coverExpenseId: string;
  participantId: string;
  personId?: string;
  personName: string;
  transactionId: string;
  sourceId: string;
  amount: number;
  currency: string;
  date: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type BudgetScope = "total" | "source";
export type BudgetCoverMode = "full-paid" | "my-share";
export type FxRateProvider = "frankfurter";
export type RecurringCadence =
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "custom";
export type RecurringTransactionType = Extract<
  TransactionType,
  "expense" | "income" | "refund" | "correction"
>;
export type RecurringOccurrenceStatus = "paid" | "skipped";

export interface Budget {
  id: string;
  name: string;
  monthlyLimit: number;
  currency: string;
  scope: BudgetScope;
  sourceId?: string;
  coverMode: BudgetCoverMode;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FxRate {
  id: string;
  baseCurrency: string;
  quoteCurrency: string;
  rate: number;
  provider: FxRateProvider;
  providerDate: string;
  fetchedAt: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringRule {
  id: string;
  title: string;
  transactionType: RecurringTransactionType;
  amount: number;
  currency: string;
  sourceId: string;
  categoryId?: string;
  notes: string;
  tags: string[];
  startDate: string;
  endDate?: string;
  cadence: RecurringCadence;
  interval: number;
  customIntervalDays?: number;
  dayOfWeek?: number;
  dayOfMonth?: number;
  monthOfYear?: number;
  subscription: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringOccurrenceRecord {
  id: string;
  ruleId: string;
  occurrenceDate: string;
  status: RecurringOccurrenceStatus;
  transactionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceSettings {
  appLock: AppLockSettings | null;
  autoBackup: AutoBackupSettings | null;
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
  people: Person[];
  coverExpenses: CoverExpense[];
  coverParticipants: CoverParticipant[];
  coverSettlements: CoverSettlement[];
  budgets: Budget[];
  fxRates: FxRate[];
  recurringRules: RecurringRule[];
  recurringOccurrences: RecurringOccurrenceRecord[];
  // Optional so the lightweight in-memory snapshot (which omits the receipt
  // archive) stays valid; backups and re-encryption populate them.
  receiptScans?: ReceiptScan[];
  receiptImages?: ReceiptImage[];
}

export type SourceInput = Omit<Source, "id" | "createdAt" | "updatedAt">;

export type CategoryInput = Omit<Category, "id" | "createdAt" | "updatedAt">;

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

export type PersonInput = Omit<Person, "id" | "createdAt" | "updatedAt">;

export type CoverParticipantInput = Omit<
  CoverParticipant,
  "id" | "coverExpenseId" | "createdAt" | "updatedAt"
>;

export type CoverExpenseInput = Omit<
  CoverExpense,
  "id" | "createdAt" | "updatedAt"
> & {
  participants: CoverParticipantInput[];
};

export type CoverSettlementInput = Omit<
  CoverSettlement,
  | "id"
  | "transactionId"
  | "currency"
  | "personId"
  | "personName"
  | "createdAt"
  | "updatedAt"
>;

export type BudgetInput = Omit<Budget, "id" | "createdAt" | "updatedAt">;

export type RecurringRuleInput = Omit<
  RecurringRule,
  "id" | "createdAt" | "updatedAt"
>;
