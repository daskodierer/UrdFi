import {
  DEFAULT_SETTINGS,
  createStarterCategories,
} from "@/lib/finance/defaults";
import type {
  Budget,
  Category,
  CategoryRule,
  CoverExpense,
  CoverParticipant,
  CoverSettlement,
  FinanceSettings,
  FinanceSnapshot,
  FxRate,
  Person,
  RecurringOccurrenceRecord,
  RecurringRule,
  Source,
  Transaction,
} from "@/lib/finance/types";
import type { ReceiptImage, ReceiptScan } from "@/lib/receipts/schema";

const DB_NAME = "urdfi";
const DB_VERSION = 7;
const SETTINGS_KEY = "settings";
const AUTO_BACKUP_DIRECTORY_KEY = "autoBackupDirectory";

// Stamped into backups. It changes only when the portable snapshot shape is
// incompatible, not when device-local stores such as file handles are added.
export const FINANCE_SCHEMA_VERSION = 6;

type StoreName =
  | "settings"
  | "sources"
  | "categories"
  | "transactions"
  | "categoryRules"
  | "people"
  | "coverExpenses"
  | "coverParticipants"
  | "coverSettlements"
  | "budgets"
  | "fxRates"
  | "recurringRules"
  | "recurringOccurrences"
  | "receiptScans"
  | "receiptImages"
  | "fileHandles";
type SettingsRecord = {
  key: typeof SETTINGS_KEY;
  value: FinanceSettings;
};
type FileHandleRecord = {
  key: typeof AUTO_BACKUP_DIRECTORY_KEY;
  value: FileSystemDirectoryHandle;
};

function isBrowser() {
  return typeof window !== "undefined" && "indexedDB" in window;
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.addEventListener("upgradeneeded", () => {
      const db = request.result;

      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }

      if (!db.objectStoreNames.contains("sources")) {
        db.createObjectStore("sources", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("categories")) {
        db.createObjectStore("categories", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("transactions")) {
        db.createObjectStore("transactions", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("categoryRules")) {
        db.createObjectStore("categoryRules", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("people")) {
        db.createObjectStore("people", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("coverExpenses")) {
        db.createObjectStore("coverExpenses", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("coverParticipants")) {
        db.createObjectStore("coverParticipants", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("coverSettlements")) {
        db.createObjectStore("coverSettlements", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("budgets")) {
        db.createObjectStore("budgets", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("fxRates")) {
        db.createObjectStore("fxRates", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("recurringRules")) {
        db.createObjectStore("recurringRules", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("recurringOccurrences")) {
        db.createObjectStore("recurringOccurrences", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("receiptScans")) {
        db.createObjectStore("receiptScans", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("receiptImages")) {
        db.createObjectStore("receiptImages", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("fileHandles")) {
        db.createObjectStore("fileHandles", { keyPath: "key" });
      }
    });

    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

async function getAll<T>(storeName: StoreName) {
  if (!isBrowser()) {
    return [];
  }

  const db = await openDatabase();

  try {
    return await requestToPromise<T[]>(
      db.transaction(storeName, "readonly").objectStore(storeName).getAll(),
    );
  } finally {
    db.close();
  }
}

async function put<T>(storeName: StoreName, value: T) {
  const db = await openDatabase();

  try {
    await requestToPromise(
      db.transaction(storeName, "readwrite").objectStore(storeName).put(value),
    );
  } finally {
    db.close();
  }
}

async function remove(storeName: StoreName, id: string) {
  const db = await openDatabase();

  try {
    await requestToPromise(
      db.transaction(storeName, "readwrite").objectStore(storeName).delete(id),
    );
  } finally {
    db.close();
  }
}

async function readSettings() {
  if (!isBrowser()) {
    return DEFAULT_SETTINGS;
  }

  const db = await openDatabase();

  try {
    const record = await requestToPromise<SettingsRecord | undefined>(
      db
        .transaction("settings", "readonly")
        .objectStore("settings")
        .get(SETTINGS_KEY),
    );

    return {
      ...DEFAULT_SETTINGS,
      ...record?.value,
    };
  } finally {
    db.close();
  }
}

export async function loadFinanceSettings(): Promise<FinanceSettings> {
  return readSettings();
}

export async function loadFinanceSnapshot(): Promise<FinanceSnapshot> {
  if (!isBrowser()) {
    return {
      categoryRules: [],
      categories: createStarterCategories(),
      coverExpenses: [],
      coverParticipants: [],
      coverSettlements: [],
      budgets: [],
      fxRates: [],
      recurringOccurrences: [],
      recurringRules: [],
      people: [],
      settings: DEFAULT_SETTINGS,
      sources: [],
      transactions: [],
    };
  }

  const [
    settings,
    sources,
    categories,
    transactions,
    categoryRules,
    people,
    coverExpenses,
    coverParticipants,
    coverSettlements,
    budgets,
    fxRates,
    recurringRules,
    recurringOccurrences,
  ] = await Promise.all([
    readSettings(),
    getAll<Source>("sources"),
    getAll<Category>("categories"),
    getAll<Transaction>("transactions"),
    getAll<CategoryRule>("categoryRules"),
    getAll<Person>("people"),
    getAll<CoverExpense>("coverExpenses"),
    getAll<CoverParticipant>("coverParticipants"),
    getAll<CoverSettlement>("coverSettlements"),
    getAll<Budget>("budgets"),
    getAll<FxRate>("fxRates"),
    getAll<RecurringRule>("recurringRules"),
    getAll<RecurringOccurrenceRecord>("recurringOccurrences"),
  ]);

  return {
    budgets,
    categoryRules,
    categories,
    coverExpenses,
    coverParticipants,
    coverSettlements,
    fxRates,
    people,
    recurringOccurrences,
    recurringRules,
    settings,
    sources,
    transactions,
  };
}

export async function saveSettings(settings: FinanceSettings) {
  await put<SettingsRecord>("settings", {
    key: SETTINGS_KEY,
    value: settings,
  });
}

export async function saveSource(source: Source) {
  await put<Source>("sources", source);
}

export async function deleteSourceRecord(id: string) {
  await remove("sources", id);
}

export async function saveCategory(category: Category) {
  await put<Category>("categories", category);
}

export async function deleteCategoryRecord(id: string) {
  await remove("categories", id);
}

export async function saveCategories(categories: Category[]) {
  await Promise.all(categories.map((category) => saveCategory(category)));
}

export async function saveTransaction(transaction: Transaction) {
  await put<Transaction>("transactions", transaction);
}

export async function deleteTransactionRecord(id: string) {
  await remove("transactions", id);
}

export async function saveCategoryRule(rule: CategoryRule) {
  await put<CategoryRule>("categoryRules", rule);
}

export async function savePerson(person: Person) {
  await put<Person>("people", person);
}

export async function deletePersonRecord(id: string) {
  await remove("people", id);
}

export async function saveCoverExpense(cover: CoverExpense) {
  await put<CoverExpense>("coverExpenses", cover);
}

export async function deleteCoverExpenseRecord(id: string) {
  await remove("coverExpenses", id);
}

export async function saveCoverParticipant(participant: CoverParticipant) {
  await put<CoverParticipant>("coverParticipants", participant);
}

export async function deleteCoverParticipantRecord(id: string) {
  await remove("coverParticipants", id);
}

export async function saveCoverSettlement(settlement: CoverSettlement) {
  await put<CoverSettlement>("coverSettlements", settlement);
}

export async function deleteCoverSettlementRecord(id: string) {
  await remove("coverSettlements", id);
}

export async function saveBudget(budget: Budget) {
  await put<Budget>("budgets", budget);
}

export async function deleteBudgetRecord(id: string) {
  await remove("budgets", id);
}

export async function saveFxRate(rate: FxRate) {
  await put<FxRate>("fxRates", rate);
}

export async function saveRecurringRule(rule: RecurringRule) {
  await put<RecurringRule>("recurringRules", rule);
}

export async function deleteRecurringRuleRecord(id: string) {
  await remove("recurringRules", id);
}

export async function saveRecurringOccurrence(record: RecurringOccurrenceRecord) {
  await put<RecurringOccurrenceRecord>("recurringOccurrences", record);
}

export async function deleteRecurringOccurrenceRecord(id: string) {
  await remove("recurringOccurrences", id);
}

export async function saveReceiptScan(scan: ReceiptScan) {
  await put<ReceiptScan>("receiptScans", scan);
}

export async function saveReceiptImages(images: ReceiptImage[]) {
  await Promise.all(images.map((image) => put<ReceiptImage>("receiptImages", image)));
}

export async function loadAutoBackupDirectory() {
  if (!isBrowser()) {
    return null;
  }

  const db = await openDatabase();

  try {
    const record = await requestToPromise<FileHandleRecord | undefined>(
      db
        .transaction("fileHandles", "readonly")
        .objectStore("fileHandles")
        .get(AUTO_BACKUP_DIRECTORY_KEY),
    );

    return record?.value ?? null;
  } finally {
    db.close();
  }
}

export async function saveAutoBackupDirectory(
  value: FileSystemDirectoryHandle,
) {
  await put<FileHandleRecord>("fileHandles", {
    key: AUTO_BACKUP_DIRECTORY_KEY,
    value,
  });
}

export async function clearAutoBackupDirectory() {
  if (!isBrowser()) {
    return;
  }

  await remove("fileHandles", AUTO_BACKUP_DIRECTORY_KEY);
}

const SNAPSHOT_STORES: StoreName[] = [
  "settings",
  "sources",
  "categories",
  "transactions",
  "categoryRules",
  "people",
  "coverExpenses",
  "coverParticipants",
  "coverSettlements",
  "budgets",
  "fxRates",
  "recurringRules",
  "recurringOccurrences",
  "receiptScans",
  "receiptImages",
];
const CLEAR_STORES: StoreName[] = [...SNAPSHOT_STORES, "fileHandles"];

function transactionDone(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.addEventListener("complete", () => resolve());
    tx.addEventListener("error", () => reject(tx.error));
    tx.addEventListener("abort", () => reject(tx.error));
  });
}

export async function clearAllData() {
  if (!isBrowser()) {
    return;
  }

  const db = await openDatabase();

  try {
    const tx = db.transaction(CLEAR_STORES, "readwrite");

    for (const store of CLEAR_STORES) {
      tx.objectStore(store).clear();
    }

    await transactionDone(tx);
  } finally {
    db.close();
  }
}

// Atomically replaces all persisted data with a snapshot (used by backup
// import). Clears every store first — including the receipt-scan archive, which
// is not part of the snapshot — then writes the snapshot in a single
// transaction so a failure rolls back rather than leaving a half-written DB.
export async function replaceAllData(snapshot: FinanceSnapshot) {
  if (!isBrowser()) {
    return;
  }

  const db = await openDatabase();

  try {
    const tx = db.transaction(SNAPSHOT_STORES, "readwrite");

    for (const store of SNAPSHOT_STORES) {
      tx.objectStore(store).clear();
    }

    tx.objectStore("settings").put({
      key: SETTINGS_KEY,
      value: snapshot.settings,
    } satisfies SettingsRecord);

    const writes: Array<[StoreName, Array<{ id: string }>]> = [
      ["sources", snapshot.sources],
      ["categories", snapshot.categories],
      ["transactions", snapshot.transactions],
      ["categoryRules", snapshot.categoryRules],
      ["people", snapshot.people],
      ["coverExpenses", snapshot.coverExpenses],
      ["coverParticipants", snapshot.coverParticipants],
      ["coverSettlements", snapshot.coverSettlements],
      ["budgets", snapshot.budgets],
      ["fxRates", snapshot.fxRates],
      ["recurringRules", snapshot.recurringRules],
      ["recurringOccurrences", snapshot.recurringOccurrences],
    ];

    for (const [store, records] of writes) {
      const objectStore = tx.objectStore(store);

      for (const record of records) {
        objectStore.put(record);
      }
    }

    await transactionDone(tx);
  } finally {
    db.close();
  }
}
