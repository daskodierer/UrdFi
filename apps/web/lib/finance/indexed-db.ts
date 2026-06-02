import {
  DEFAULT_SETTINGS,
  createStarterCategories,
} from "@/lib/finance/defaults";
import type {
  Category,
  CategoryRule,
  FinanceSettings,
  FinanceSnapshot,
  Source,
  Transaction,
} from "@/lib/finance/types";
import type { ReceiptImage, ReceiptScan } from "@/lib/receipts/schema";

const DB_NAME = "urdfi";
const DB_VERSION = 2;
const SETTINGS_KEY = "settings";

type StoreName =
  | "settings"
  | "sources"
  | "categories"
  | "transactions"
  | "categoryRules"
  | "receiptScans"
  | "receiptImages";
type SettingsRecord = {
  key: typeof SETTINGS_KEY;
  value: FinanceSettings;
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

      if (!db.objectStoreNames.contains("receiptScans")) {
        db.createObjectStore("receiptScans", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("receiptImages")) {
        db.createObjectStore("receiptImages", { keyPath: "id" });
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

export async function loadFinanceSnapshot(): Promise<FinanceSnapshot> {
  if (!isBrowser()) {
    return {
      categoryRules: [],
      categories: createStarterCategories(),
      settings: DEFAULT_SETTINGS,
      sources: [],
      transactions: [],
    };
  }

  const [settings, sources, categories, transactions, categoryRules] =
    await Promise.all([
      readSettings(),
      getAll<Source>("sources"),
      getAll<Category>("categories"),
      getAll<Transaction>("transactions"),
      getAll<CategoryRule>("categoryRules"),
    ]);

  return {
    categoryRules,
    categories,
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

export async function saveReceiptScan(scan: ReceiptScan) {
  await put<ReceiptScan>("receiptScans", scan);
}

export async function saveReceiptImages(images: ReceiptImage[]) {
  await Promise.all(images.map((image) => put<ReceiptImage>("receiptImages", image)));
}
