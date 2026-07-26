import type { UrdfiBackup } from "@/lib/finance/backup";
import {
  DEFAULT_SETTINGS,
  createStarterCategories,
} from "@/lib/finance/defaults";
import {
  createEncryptedBackupWithKey,
  type UrdfiEncryptedBackup,
} from "@/lib/finance/encrypted-backup";
import type {
  AppLockSettings,
  AutoBackupSettings,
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
import {
  decryptText,
  encryptText,
  type CiphertextPayload,
} from "@/lib/security/app-lock";
import {
  decryptRecord,
  encryptRecord,
  isEncryptedRecord,
} from "@/lib/security/record-cipher";

const DB_NAME = "urdfi";
const DB_VERSION = 7;
const SETTINGS_KEY = "settings";
const AUTO_BACKUP_DIRECTORY_KEY = "autoBackupDirectory";

// Stamped into backups. It changes only when the portable snapshot shape is
// incompatible, not when device-local stores such as file handles are added.
// Bumped to 7 when receiptScans/receiptImages joined the portable snapshot so
// pre-receipt v6 backups are rejected on import rather than silently wiping the
// current receipt archive.
export const FINANCE_SCHEMA_VERSION = 7;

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
type StoredSettingsValue = FinanceSettings & {
  receiptOcrApiKeyCipher?: CiphertextPayload;
};

// A settings delta. `appLock` and `autoBackup` accept a partial too: callers
// rebuild those nested objects from an in-memory copy that can predate another
// tab's write, so they are merged field-by-field against the stored record
// instead of replacing it. An explicit `null` still clears the whole object.
export type FinanceSettingsPatch = Omit<
  Partial<FinanceSettings>,
  "appLock" | "autoBackup"
> & {
  appLock?: Partial<AppLockSettings> | null;
  autoBackup?: Partial<AutoBackupSettings> | null;
};

// Stores whose records are encrypted at rest when an app-lock key is active.
// `settings` is excluded (it carries the lock-bootstrap kdf/keyCheck and benign
// UI prefs that must stay readable while locked — only its API key is
// field-encrypted); `fileHandles` holds a non-serializable directory handle.
const ENCRYPTED_STORES = new Set<StoreName>([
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
]);

// The passphrase-derived AES-GCM key for the unlocked session. Sensitive
// records must never be written while this is null.
let activeKey: CryptoKey | null = null;

export function setRecordEncryptionKey(key: CryptoKey | null) {
  activeKey = key;
}

type PreparedSettingsPatch = {
  apiKeyCipher?: CiphertextPayload;
  apiKeyProvided: boolean;
  fields: FinanceSettingsPatch;
};

// At-rest settings transform. The record itself stays plaintext, but the Gemini
// API key — the one secret in settings — is encrypted as a field when a key is
// active, then blanked from the plaintext field. Sealing it happens here,
// before any transaction opens, because crypto.subtle is async and would
// auto-close an open IDB transaction mid-flight.
async function prepareSettingsPatch(
  partial: FinanceSettingsPatch,
): Promise<PreparedSettingsPatch> {
  const apiKeyProvided = "receiptOcrApiKey" in partial;
  let apiKeyCipher: CiphertextPayload | undefined;

  if (apiKeyProvided && partial.receiptOcrApiKey) {
    if (!activeKey) {
      throw new Error("Cannot store the OCR API key while UrdFi is locked.");
    }

    apiKeyCipher = await encryptText(partial.receiptOcrApiKey, activeKey);
  }

  const fields: FinanceSettingsPatch = { ...partial };
  delete fields.receiptOcrApiKey;

  // A key set to undefined means "not provided". Writing it through would
  // shadow the stored value *and* the DEFAULT_SETTINGS fallback applied on
  // read, so drop those keys instead.
  for (const key of Object.keys(fields) as (keyof FinanceSettingsPatch)[]) {
    if (fields[key] === undefined) {
      delete fields[key];
    }
  }

  return { apiKeyCipher, apiKeyProvided, fields };
}

function mergeNestedSetting<T extends object>(
  base: T | null | undefined,
  patch: Partial<T> | null | undefined,
): T | null {
  if (patch === undefined) {
    return base ?? null;
  }

  if (patch === null) {
    return null;
  }

  // The caller may have sent only the fields it changed; the rest come from the
  // stored object. Complete by construction for every caller that creates one.
  return { ...(base ?? {}), ...patch } as T;
}

function mergeStoredSettings(
  base: StoredSettingsValue,
  patch: PreparedSettingsPatch,
): StoredSettingsValue {
  return {
    ...base,
    ...patch.fields,
    appLock: mergeNestedSetting(base.appLock, patch.fields.appLock),
    autoBackup: mergeNestedSetting(base.autoBackup, patch.fields.autoBackup),
    // Keep the API key out of the plaintext record; carry the (possibly
    // updated, otherwise preserved) cipher instead.
    receiptOcrApiKey: "",
    receiptOcrApiKeyCipher: patch.apiKeyProvided
      ? patch.apiKeyCipher
      : base.receiptOcrApiKeyCipher,
  };
}

async function fromStoredSettingsValue(
  value: StoredSettingsValue | undefined,
): Promise<FinanceSettings> {
  const { receiptOcrApiKeyCipher, ...rest } = {
    ...DEFAULT_SETTINGS,
    ...value,
  };

  if (receiptOcrApiKeyCipher && activeKey) {
    return {
      ...rest,
      receiptOcrApiKey: await decryptText(receiptOcrApiKeyCipher, activeKey),
    };
  }

  // Locked (no key) but the key is encrypted: surface it blank rather than
  // leaking ciphertext into the in-memory string.
  if (receiptOcrApiKeyCipher) {
    return { ...rest, receiptOcrApiKey: "" };
  }

  return rest;
}

async function encryptRecordsForStore(
  store: StoreName,
  records: readonly unknown[],
): Promise<readonly unknown[]> {
  if (!ENCRYPTED_STORES.has(store)) {
    return records;
  }

  if (!activeKey) {
    if (records.length === 0) {
      return records;
    }

    throw new Error("Cannot write encrypted records without an unlocked key.");
  }

  const key = activeKey;

  return Promise.all(
    records.map((record) =>
      encryptRecord(record as Record<string, unknown>, "id", key),
    ),
  );
}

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

async function getAll<T>(storeName: StoreName): Promise<T[]> {
  if (!isBrowser()) {
    return [];
  }

  const db = await openDatabase();
  let raw: unknown[];

  try {
    raw = await requestToPromise<unknown[]>(
      db.transaction(storeName, "readonly").objectStore(storeName).getAll(),
    );
  } finally {
    db.close();
  }

  if (!ENCRYPTED_STORES.has(storeName)) {
    return raw as T[];
  }

  return Promise.all(
    raw.map((record) => {
      if (!isEncryptedRecord(record)) {
        return record as T;
      }

      if (!activeKey) {
        throw new Error("Cannot read encrypted data without an unlocked key.");
      }

      return decryptRecord<T>(record, activeKey);
    }),
  );
}

async function put<T>(storeName: StoreName, value: T) {
  // Encrypt before opening the transaction; crypto.subtle is async and an IDB
  // transaction auto-closes if we await mid-flight.
  if (ENCRYPTED_STORES.has(storeName) && !activeKey) {
    throw new Error("Cannot write encrypted records without an unlocked key.");
  }

  const record =
    activeKey && ENCRYPTED_STORES.has(storeName)
      ? await encryptRecord(value as Record<string, unknown>, "id", activeKey)
      : value;

  const db = await openDatabase();

  try {
    await requestToPromise(
      db.transaction(storeName, "readwrite").objectStore(storeName).put(record),
    );
  } finally {
    db.close();
  }
}

type StorePutOperation = {
  record: unknown;
  store: StoreName;
};

async function encryptPutOperations(
  operations: readonly StorePutOperation[],
) {
  const storesWithRecords = new Map<StoreName, unknown[]>();

  for (const operation of operations) {
    const records = storesWithRecords.get(operation.store) ?? [];

    records.push(operation.record);
    storesWithRecords.set(operation.store, records);
  }

  const encryptedRecordsByStore = new Map<StoreName, readonly unknown[]>();

  await Promise.all(
    Array.from(storesWithRecords.entries()).map(async ([store, records]) => {
      encryptedRecordsByStore.set(
        store,
        await encryptRecordsForStore(store, records),
      );
    }),
  );

  const recordIndexByStore = new Map<StoreName, number>();

  return operations.map((operation) => {
    const records = encryptedRecordsByStore.get(operation.store) ?? [];
    const index = recordIndexByStore.get(operation.store) ?? 0;
    const record = records[index];

    if (record === undefined) {
      throw new Error(`Missing prepared record for ${operation.store}.`);
    }

    recordIndexByStore.set(operation.store, index + 1);

    return {
      record,
      store: operation.store,
    };
  });
}

async function putAtomic(operations: readonly StorePutOperation[]) {
  if (!isBrowser() || operations.length === 0) {
    return;
  }

  const encryptedOperations = await encryptPutOperations(operations);
  const stores = Array.from(
    new Set(encryptedOperations.map((operation) => operation.store)),
  );
  const db = await openDatabase();

  try {
    const tx = db.transaction(stores, "readwrite");

    for (const operation of encryptedOperations) {
      tx.objectStore(operation.store).put(operation.record);
    }

    await transactionDone(tx);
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

// Deletes records and rewrites others across one or more stores in a single
// transaction, so a cascade (e.g. a category plus the rows whose reference to it
// has to be cleared) either fully applies or fully rolls back. Rewrites are
// encrypted before the transaction opens; deletes never touch ciphertext.
export async function applyRecordChangesAtomic(input: {
  deletes?: readonly { id: string; store: StoreName }[];
  puts?: readonly StorePutOperation[];
}) {
  const deletes = input.deletes ?? [];
  const puts = input.puts ?? [];

  if (!isBrowser() || (deletes.length === 0 && puts.length === 0)) {
    return;
  }

  const encryptedPuts = await encryptPutOperations(puts);
  const stores = Array.from(
    new Set([...deletes, ...encryptedPuts].map((operation) => operation.store)),
  );
  const db = await openDatabase();

  try {
    const tx = db.transaction(stores, "readwrite");

    for (const operation of deletes) {
      tx.objectStore(operation.store).delete(operation.id);
    }

    for (const operation of encryptedPuts) {
      tx.objectStore(operation.store).put(operation.record);
    }

    await transactionDone(tx);
  } finally {
    db.close();
  }
}

// Deletes records across one or more stores in a single transaction, so a
// cascade (e.g. a transaction plus its receipt scan and images) either fully
// applies or fully rolls back. Deletes don't touch ciphertext, so no key needed.
export async function deleteRecordsAtomic(
  operations: readonly { id: string; store: StoreName }[],
) {
  await applyRecordChangesAtomic({ deletes: operations });
}

async function readSettings() {
  if (!isBrowser()) {
    return DEFAULT_SETTINGS;
  }

  const db = await openDatabase();

  try {
    const record = await requestToPromise<
      { key: string; value: StoredSettingsValue } | undefined
    >(
      db
        .transaction("settings", "readonly")
        .objectStore("settings")
        .get(SETTINGS_KEY),
    );

    return fromStoredSettingsValue(record?.value);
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

// Read-modify-write a subset of settings fields inside a single transaction, so
// a concurrent tab writing *other* fields (e.g. the app-lock salt/keyCheck) is
// never clobbered by a stale full-record overwrite. Only the keys present in
// `partial` change; every other field is preserved from the freshly-read
// record, and `appLock`/`autoBackup` merge one level deeper still. There is
// deliberately no "overwrite the whole record from an in-memory snapshot"
// primitive — replaceAllData writes settings through this same merge.
export async function patchSettings(
  partial: FinanceSettingsPatch,
): Promise<FinanceSettings> {
  if (!isBrowser()) {
    return {
      ...DEFAULT_SETTINGS,
      ...partial,
      appLock: mergeNestedSetting(DEFAULT_SETTINGS.appLock, partial.appLock),
      autoBackup: mergeNestedSetting(
        DEFAULT_SETTINGS.autoBackup,
        partial.autoBackup,
      ),
    };
  }

  const patch = await prepareSettingsPatch(partial);
  const db = await openDatabase();

  try {
    const tx = db.transaction("settings", "readwrite");
    const store = tx.objectStore("settings");
    const record = await requestToPromise<
      { key: string; value: StoredSettingsValue } | undefined
    >(store.get(SETTINGS_KEY));
    const base: StoredSettingsValue = { ...DEFAULT_SETTINGS, ...record?.value };
    const merged = mergeStoredSettings(base, patch);

    store.put({ key: SETTINGS_KEY, value: merged } satisfies SettingsRecord);
    await transactionDone(tx);

    return fromStoredSettingsValue(merged);
  } finally {
    db.close();
  }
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

export async function saveCoverExpenseWithParticipants(input: {
  cover: CoverExpense;
  participants: CoverParticipant[];
}) {
  await putAtomic([
    { store: "coverExpenses", record: input.cover },
    ...input.participants.map((participant) => ({
      store: "coverParticipants" as const,
      record: participant,
    })),
  ]);
}

export async function saveCoverSettlement(settlement: CoverSettlement) {
  await put<CoverSettlement>("coverSettlements", settlement);
}

export async function saveCoverSettlementWithTransaction(input: {
  settlement: CoverSettlement;
  transaction: Transaction;
}) {
  await putAtomic([
    { store: "transactions", record: input.transaction },
    { store: "coverSettlements", record: input.settlement },
  ]);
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

export async function saveRecurringOccurrence(
  record: RecurringOccurrenceRecord,
) {
  await put<RecurringOccurrenceRecord>("recurringOccurrences", record);
}

export async function saveRecurringOccurrenceWithTransaction(input: {
  occurrence: RecurringOccurrenceRecord;
  transaction: Transaction;
}) {
  await putAtomic([
    { store: "transactions", record: input.transaction },
    { store: "recurringOccurrences", record: input.occurrence },
  ]);
}

export async function deleteRecurringOccurrenceRecord(id: string) {
  await remove("recurringOccurrences", id);
}

export async function saveReceiptScan(scan: ReceiptScan) {
  await put<ReceiptScan>("receiptScans", scan);
}

export async function saveReceiptImages(images: ReceiptImage[]) {
  await Promise.all(
    images.map((image) => put<ReceiptImage>("receiptImages", image)),
  );
}

export async function saveReceiptExpense(input: {
  cover?: CoverExpense;
  coverParticipants?: CoverParticipant[];
  receiptImages: ReceiptImage[];
  receiptScan: ReceiptScan;
  transaction: Transaction;
}) {
  await putAtomic([
    { store: "receiptScans", record: input.receiptScan },
    ...input.receiptImages.map((image) => ({
      store: "receiptImages" as const,
      record: image,
    })),
    { store: "transactions", record: input.transaction },
    ...(input.cover ? [{ store: "coverExpenses" as const, record: input.cover }] : []),
    ...(input.coverParticipants ?? []).map((participant) => ({
      store: "coverParticipants" as const,
      record: participant,
    })),
  ]);
}

// Encrypts a backup with the active session key so unattended auto-backup can
// write an encrypted file without a passphrase. The caller passes the app-lock
// kdf so the file is restorable with the user's app-lock passphrase (the active
// key was derived from exactly that passphrase + kdf).
export async function encryptBackupWithActiveKey(input: {
  backup: UrdfiBackup;
  kdf: AppLockSettings["kdf"];
}): Promise<UrdfiEncryptedBackup> {
  if (!activeKey) {
    throw new Error("Cannot create an encrypted backup while UrdFi is locked.");
  }

  return createEncryptedBackupWithKey({
    backup: input.backup,
    key: activeKey,
    kdf: input.kdf,
  });
}

// The receipt archive is not part of the lightweight snapshot loaded on every
// refresh; it is read on demand for backup export and re-encryption.
export async function loadReceiptArchive(): Promise<{
  receiptImages: ReceiptImage[];
  receiptScans: ReceiptScan[];
}> {
  const [receiptScans, receiptImages] = await Promise.all([
    getAll<ReceiptScan>("receiptScans"),
    getAll<ReceiptImage>("receiptImages"),
  ]);

  return { receiptImages, receiptScans };
}

// Receipt images are keyed by id and encrypted at rest, so their scanId isn't a
// queryable index. Decrypt the archive and map the given scan ids to their image
// ids so a transaction delete can cascade to its receipt blobs.
export async function findReceiptImageIds(
  scanIds: readonly string[],
): Promise<string[]> {
  if (!isBrowser() || scanIds.length === 0) {
    return [];
  }

  const wanted = new Set(scanIds);
  const images = await getAll<ReceiptImage>("receiptImages");

  return images
    .filter((image) => wanted.has(image.scanId))
    .map((image) => image.id);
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

export type ReplaceAllDataInput = Omit<FinanceSnapshot, "settings"> & {
  // Settings are patched, not replaced: pass only the fields this write means
  // to change.
  settings: FinanceSettingsPatch;
};

// Atomically replaces all persisted data with a snapshot (used by backup import
// and first-run/app-lock setup). Every record is encrypted (when a key is
// active) BEFORE the transaction opens, then the stores are cleared and
// rewritten in a single transaction so a failure rolls back rather than leaving
// a half-written DB. Includes the receipt archive so a JSON round-trip is
// lossless.
//
// Settings are the exception: they are read-modify-written inside the same
// transaction like patchSettings does, so a concurrent tab's app-lock or
// auto-backup write is not clobbered by the caller's in-memory snapshot.
// Returns the merged settings so the caller can adopt what actually landed.
export async function replaceAllData(
  input: ReplaceAllDataInput,
): Promise<FinanceSettings> {
  if (!isBrowser()) {
    return {
      ...DEFAULT_SETTINGS,
      ...input.settings,
      appLock: mergeNestedSetting(
        DEFAULT_SETTINGS.appLock,
        input.settings.appLock,
      ),
      autoBackup: mergeNestedSetting(
        DEFAULT_SETTINGS.autoBackup,
        input.settings.autoBackup,
      ),
    };
  }

  const patch = await prepareSettingsPatch(input.settings);
  const storeRecords: Array<[StoreName, readonly unknown[]]> = [
    ["sources", input.sources],
    ["categories", input.categories],
    ["transactions", input.transactions],
    ["categoryRules", input.categoryRules],
    ["people", input.people],
    ["coverExpenses", input.coverExpenses],
    ["coverParticipants", input.coverParticipants],
    ["coverSettlements", input.coverSettlements],
    ["budgets", input.budgets],
    ["fxRates", input.fxRates],
    ["recurringRules", input.recurringRules],
    ["recurringOccurrences", input.recurringOccurrences],
    ["receiptScans", input.receiptScans ?? []],
    ["receiptImages", input.receiptImages ?? []],
  ];
  const writes = await Promise.all(
    storeRecords.map(
      async ([store, records]) =>
        [store, await encryptRecordsForStore(store, records)] as [
          StoreName,
          readonly unknown[],
        ],
    ),
  );

  const db = await openDatabase();

  try {
    const tx = db.transaction(SNAPSHOT_STORES, "readwrite");
    const settingsStore = tx.objectStore("settings");
    // Read before the clear below, and inside this transaction, so the merge
    // sees whatever another tab wrote up to this point.
    const settingsRecord = await requestToPromise<
      { key: string; value: StoredSettingsValue } | undefined
    >(settingsStore.get(SETTINGS_KEY));
    const base: StoredSettingsValue = {
      ...DEFAULT_SETTINGS,
      ...settingsRecord?.value,
    };
    const merged = mergeStoredSettings(base, patch);

    for (const store of SNAPSHOT_STORES) {
      tx.objectStore(store).clear();
    }

    settingsStore.put({
      key: SETTINGS_KEY,
      value: merged,
    } satisfies SettingsRecord);

    for (const [store, records] of writes) {
      const objectStore = tx.objectStore(store);

      for (const record of records) {
        objectStore.put(record);
      }
    }

    await transactionDone(tx);

    return fromStoredSettingsValue(merged);
  } finally {
    db.close();
  }
}
