"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { hexToHslTriplet } from "@/lib/colors";
import {
  serializeAutoBackup,
  writeAutoBackupFile,
} from "@/lib/finance/auto-backup";
import { normalizeRuleText } from "@/lib/finance/auto-categorize";
import {
  DEFAULT_SETTINGS,
  createStarterCategories,
} from "@/lib/finance/defaults";
import {
  applyRecordChangesAtomic,
  deleteBudgetRecord,
  deleteRecordsAtomic,
  deleteRecurringOccurrenceRecord,
  deleteRecurringRuleRecord,
  clearAllData,
  encryptBackupWithActiveKey,
  findReceiptImageIds,
  FINANCE_SCHEMA_VERSION,
  loadFinanceSettings,
  loadFinanceSnapshot,
  loadAutoBackupDirectory,
  loadReceiptArchive,
  replaceAllData,
  setRecordEncryptionKey,
  saveBudget,
  saveCategories,
  saveCategory,
  saveCategoryRule,
  saveCoverExpenseWithParticipants,
  saveCoverSettlementWithTransaction,
  saveFxRate,
  savePerson,
  saveReceiptExpense,
  saveRecurringOccurrence,
  saveRecurringOccurrenceWithTransaction,
  saveRecurringRule,
  patchSettings,
  saveSource,
  saveTransaction,
  type FinanceSettingsPatch,
} from "@/lib/finance/indexed-db";
import { createBackup, type UrdfiBackup } from "@/lib/finance/backup";
import type {
  Budget,
  BudgetInput,
  Category,
  CategoryInput,
  CategoryRule,
  CoverExpense,
  CoverExpenseInput,
  CoverParticipant,
  CoverSettlement,
  CoverSettlementInput,
  FinanceSettings,
  FinanceSnapshot,
  FxRate,
  Person,
  PersonInput,
  RecurringOccurrenceRecord,
  RecurringRule,
  RecurringRuleInput,
  Source,
  SourceInput,
  Transaction,
  TransactionInput,
  TransactionPatch,
  TransactionPhoto,
} from "@/lib/finance/types";
import { fetchFxRate, getFxRateId } from "@/lib/fx/rates";
import { createId, nowIso } from "@/lib/id";
import {
  createCoverFromReceipt,
  createTransactionFromReceipt,
} from "@/lib/receipts/create-transaction";
import type { ReceiptImage, ReceiptScanResult } from "@/lib/receipts/schema";
import { setSourceRulesArchived } from "@/lib/recurring/engine";
import {
  APP_LOCK_MIN_PASSPHRASE_LENGTH,
  createWebAuthnUnlockSettings,
  createAppLockSettings,
  deriveAppLockKey,
  normalizeIdleTimeoutMinutes,
  normalizePassphrase,
  unlockAppLockKey,
  unlockAppLockKeyWithWebAuthn,
} from "@/lib/security/app-lock";

type FirstRunInput = {
  idleTimeoutMinutes: number;
  passphrase: string;
  primaryCurrency: string;
  source: SourceInput;
};

type ReceiptImageInput = Omit<ReceiptImage, "scanId">;

type ReceiptExpenseInput = {
  categoryId?: string;
  createCover?: boolean;
  date: string;
  images: ReceiptImageInput[];
  meName?: string;
  parserVersion: number;
  photos?: TransactionPhoto[];
  rawModelResponse?: unknown;
  scan: ReceiptScanResult;
  sourceId: string;
};

type FinanceContextValue = {
  addBudget: (input: BudgetInput) => Promise<void>;
  addCategory: (input: CategoryInput) => Promise<void>;
  addCoverExpense: (input: CoverExpenseInput) => Promise<void>;
  addPerson: (input: PersonInput) => Promise<void>;
  addRecurringRule: (input: RecurringRuleInput) => Promise<void>;
  addSource: (input: SourceInput) => Promise<void>;
  addTransaction: (
    input: TransactionInput,
    options?: { learnCategory?: boolean },
  ) => Promise<Transaction>;
  addReceiptExpense: (input: ReceiptExpenseInput) => Promise<{
    cover?: CoverExpense;
    transaction: Transaction;
  }>;
  appLockError: string | null;
  autoBackupStatus: string | null;
  budgets: Budget[];
  categories: Category[];
  categoryRules: CategoryRule[];
  coverExpenses: CoverExpense[];
  coverParticipants: CoverParticipant[];
  coverSettlements: CoverSettlement[];
  bulkDeleteTransactions: (ids: string[]) => Promise<void>;
  bulkUpdateTransactions: (
    ids: string[],
    patch: TransactionPatch,
  ) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  deleteCoverExpense: (id: string) => Promise<void>;
  deletePerson: (id: string) => Promise<void>;
  deleteRecurringRule: (id: string) => Promise<void>;
  // Resolves `{ archived: true }` when the source still has ledger history and
  // was archived instead of deleted.
  deleteSource: (id: string) => Promise<{ archived: boolean }>;
  deleteTransaction: (id: string) => Promise<void>;
  error: string | null;
  exportBackup: () => Promise<UrdfiBackup>;
  fxRates: FxRate[];
  importBackup: (
    backup: UrdfiBackup,
  ) => Promise<{ error?: string; ok: boolean }>;
  isAppLockEnabled: boolean;
  isAppLocked: boolean;
  isFirstRun: boolean;
  isLoading: boolean;
  isSecuritySetupRequired: boolean;
  lockApp: () => void;
  markRecurringOccurrencePaid: (input: {
    occurrenceDate: string;
    ruleId: string;
  }) => Promise<void>;
  people: Person[];
  refresh: () => Promise<void>;
  refreshFxRate: (input: {
    baseCurrency: string;
    quoteCurrency: string;
  }) => Promise<FxRate | undefined>;
  runAutoBackup: (options?: {
    requestPermission?: boolean;
  }) => Promise<{ error?: string; ok: boolean }>;
  recurringOccurrences: RecurringOccurrenceRecord[];
  recurringRules: RecurringRule[];
  seedCategories: () => Promise<void>;
  settleCoverParticipant: (input: CoverSettlementInput) => Promise<void>;
  settings: FinanceSettings;
  setupAppLock: (input: {
    idleTimeoutMinutes: number;
    passphrase: string;
  }) => Promise<{ error?: string; ok: boolean }>;
  setupWebAuthnUnlock: (input: {
    passphrase: string;
  }) => Promise<{ error?: string; ok: boolean }>;
  skipRecurringOccurrence: (input: {
    occurrenceDate: string;
    ruleId: string;
  }) => Promise<void>;
  setupFirstRun: (
    input: FirstRunInput,
  ) => Promise<{ error?: string; ok: boolean }>;
  sources: Source[];
  wipeAll: () => Promise<void>;
  transactions: Transaction[];
  updateBudget: (id: string, input: BudgetInput) => Promise<void>;
  updateCategory: (id: string, input: CategoryInput) => Promise<void>;
  updatePerson: (id: string, input: PersonInput) => Promise<void>;
  updateRecurringRule: (id: string, input: RecurringRuleInput) => Promise<void>;
  updateAppLockIdleTimeout: (minutes: number) => Promise<void>;
  updateSettings: (settings: Partial<FinanceSettings>) => Promise<void>;
  updateSource: (id: string, input: SourceInput) => Promise<void>;
  updateTransaction: (
    id: string,
    input: TransactionInput,
    options?: { learnCategory?: boolean },
  ) => Promise<void>;
  unlockApp: (input: {
    passphrase: string;
  }) => Promise<{ error?: string; ok: boolean }>;
  unlockAppWithWebAuthn: () => Promise<{ error?: string; ok: boolean }>;
  clearWebAuthnUnlock: () => Promise<void>;
};

const FinanceContext = createContext<FinanceContextValue | null>(null);

// How long the page may stay hidden before it counts as backgrounded rather
// than "a picker is in front of it". One minute matches the shortest idle
// timeout the app offers, so hidden time is never treated more leniently than
// idle time.
const BACKGROUND_LOCK_GRACE_MS = 60_000;

function applyTheme(settings: FinanceSettings) {
  const root = document.documentElement;
  const preferredDark = window.matchMedia(
    "(prefers-color-scheme: dark)",
  ).matches;
  const isDark =
    settings.themeMode === "dark" ||
    (settings.themeMode === "system" && preferredDark);

  root.classList.toggle("dark", isDark);
  root.style.setProperty("--primary", hexToHslTriplet(settings.accentColor));
  root.style.setProperty("--ring", hexToHslTriplet(settings.accentColor));
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<FinanceSettings>(DEFAULT_SETTINGS);
  const [sources, setSources] = useState<Source[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [fxRates, setFxRates] = useState<FxRate[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [recurringOccurrences, setRecurringOccurrences] = useState<
    RecurringOccurrenceRecord[]
  >([]);
  const [coverExpenses, setCoverExpenses] = useState<CoverExpense[]>([]);
  const [coverParticipants, setCoverParticipants] = useState<
    CoverParticipant[]
  >([]);
  const [coverSettlements, setCoverSettlements] = useState<CoverSettlement[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appLockError, setAppLockError] = useState<string | null>(null);
  const [autoBackupStatus, setAutoBackupStatus] = useState<string | null>(null);
  const [isAppUnlocked, setIsAppUnlocked] = useState(false);

  const clearSensitiveState = useCallback(() => {
    setSources([]);
    setCategories([]);
    setTransactions([]);
    setCategoryRules([]);
    setBudgets([]);
    setFxRates([]);
    setPeople([]);
    setRecurringRules([]);
    setRecurringOccurrences([]);
    setCoverExpenses([]);
    setCoverParticipants([]);
    setCoverSettlements([]);
  }, []);

  const hydrateSnapshot = useCallback((snapshot: FinanceSnapshot) => {
    setSettings(snapshot.settings);
    setSources(snapshot.sources);
    setCategories(snapshot.categories);
    setTransactions(snapshot.transactions);
    setCategoryRules(snapshot.categoryRules);
    setBudgets(snapshot.budgets);
    setFxRates(snapshot.fxRates);
    setPeople(snapshot.people);
    setRecurringRules(snapshot.recurringRules);
    setRecurringOccurrences(snapshot.recurringOccurrences);
    setCoverExpenses(snapshot.coverExpenses);
    setCoverParticipants(snapshot.coverParticipants);
    setCoverSettlements(snapshot.coverSettlements);
  }, []);

  const refresh = useCallback(
    async (options?: { unlocked?: boolean }) => {
      setIsLoading(true);
      setError(null);

      try {
        const nextSettings = await loadFinanceSettings();
        const requiresSecuritySetup =
          nextSettings.firstRunComplete && !nextSettings.appLock?.enabled;
        const canReadData =
          !requiresSecuritySetup &&
          (!nextSettings.appLock?.enabled ||
            options?.unlocked ||
            isAppUnlocked);

        setSettings(nextSettings);

        if (!canReadData) {
          clearSensitiveState();
          setIsAppUnlocked(false);
          return;
        }

        const snapshot = await loadFinanceSnapshot();
        hydrateSnapshot(snapshot);
      } catch {
        setError("Local storage is unavailable.");
      } finally {
        setIsLoading(false);
      }
    },
    [clearSensitiveState, hydrateSnapshot, isAppUnlocked],
  );

  useEffect(() => {
    // IndexedDB hydration has to happen after the browser mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  useEffect(() => {
    applyTheme(settings);

    if (settings.themeMode !== "system") {
      return;
    }

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme(settings);

    media.addEventListener("change", onChange);

    return () => media.removeEventListener("change", onChange);
  }, [settings]);

  const isAppLockEnabled = Boolean(settings.appLock?.enabled);
  const isAppLocked = isAppLockEnabled && !isAppUnlocked;
  const isSecuritySetupRequired =
    settings.firstRunComplete && !settings.appLock?.enabled;

  const lockApp = useCallback(() => {
    if (!settings.appLock?.enabled) {
      return;
    }

    // Drop the in-memory decryption key first so no write can land in cleartext
    // while locked, then clear decrypted React state.
    setRecordEncryptionKey(null);
    setAppLockError(null);
    setIsAppUnlocked(false);
    clearSensitiveState();
  }, [clearSensitiveState, settings.appLock?.enabled]);

  useEffect(() => {
    if (!settings.appLock?.enabled || !isAppUnlocked) {
      return;
    }

    const timeoutMs =
      normalizeIdleTimeoutMinutes(settings.appLock.idleTimeoutMinutes) * 60000;
    const events = ["mousedown", "keydown", "touchstart", "scroll"] as const;
    let timeoutId: number | undefined;

    const resetTimer = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }

      timeoutId = window.setTimeout(lockApp, timeoutMs);
    };

    resetTimer();

    for (const eventName of events) {
      window.addEventListener(eventName, resetTimer);
    }

    return () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }

      for (const eventName of events) {
        window.removeEventListener(eventName, resetTimer);
      }
    };
  }, [
    isAppUnlocked,
    lockApp,
    settings.appLock?.enabled,
    settings.appLock?.idleTimeoutMinutes,
  ]);

  useEffect(() => {
    if (!settings.appLock?.enabled || !isAppUnlocked) {
      return;
    }

    // A backgrounded PWA/TWA has its timers throttled/frozen, so the idle
    // timeout above can't relock the app that reopens from recents hours later.
    // Hiding alone is not enough to lock on, though: in the Android TWA the
    // system file chooser, a camera capture intent and showDirectoryPicker()
    // all hide the page, and locking there unmounts the picker's input and
    // silently drops the result. Give the page a grace window to come back —
    // lock when it expires while still hidden, or on return if it already
    // elapsed while timers were frozen. pagehide still locks immediately,
    // since the page may be discarded from there.
    let hiddenAt: number | null = null;
    let timeoutId: number | undefined;

    const cancelPendingLock = () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
        timeoutId = undefined;
      }
    };

    const onVisibilityChange = () => {
      cancelPendingLock();

      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        timeoutId = window.setTimeout(lockApp, BACKGROUND_LOCK_GRACE_MS);

        return;
      }

      if (
        hiddenAt !== null &&
        Date.now() - hiddenAt >= BACKGROUND_LOCK_GRACE_MS
      ) {
        lockApp();
      }

      hiddenAt = null;
    };

    // Re-arm if this effect (re-)ran while the page was already hidden; there
    // will be no further visibilitychange until it comes back.
    if (document.visibilityState === "hidden") {
      onVisibilityChange();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", lockApp);

    return () => {
      cancelPendingLock();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", lockApp);
    };
  }, [isAppUnlocked, lockApp, settings.appLock?.enabled]);

  const updateSettings = useCallback(
    async (partial: Partial<FinanceSettings>) => {
      // Optimistically apply the delta for a snappy UI, then persist only that
      // delta via a read-modify-write so a concurrent tab's writes to other
      // settings fields (e.g. the app-lock salt) survive.
      setSettings((current) => ({ ...current, ...partial }));
      await patchSettings(partial);
    },
    [],
  );

  const buildSnapshot = useCallback(
    (): FinanceSnapshot => ({
      budgets,
      categories,
      categoryRules,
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
    }),
    [
      budgets,
      categories,
      categoryRules,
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
    ],
  );

  const exportBackup = useCallback(
    async () =>
      createBackup({
        exportedAt: nowIso(),
        schemaVersion: FINANCE_SCHEMA_VERSION,
        // Merge the receipt archive (held in IndexedDB, not in memory) so the
        // backup is a lossless round-trip.
        snapshot: { ...buildSnapshot(), ...(await loadReceiptArchive()) },
      }),
    [buildSnapshot],
  );

  const runAutoBackup = useCallback(
    async (options?: { requestPermission?: boolean }) => {
      if (!settings.autoBackup?.enabled) {
        return { error: "Auto-backup is off.", ok: false };
      }

      if (isAppLocked) {
        return { error: "Unlock UrdFi before backing up.", ok: false };
      }

      const directory = await loadAutoBackupDirectory();

      if (!directory) {
        return { error: "Choose a backup folder.", ok: false };
      }

      const format = settings.autoBackup.format ?? "plain";
      const appLock = settings.appLock;

      if (format === "encrypted" && !appLock) {
        return {
          error: "Set up the app lock to write encrypted backups.",
          ok: false,
        };
      }

      try {
        const contents = await serializeAutoBackup({
          backup: await exportBackup(),
          encrypt: (backup) =>
            encryptBackupWithActiveKey({ backup, kdf: appLock!.kdf }),
          format,
        });

        await writeAutoBackupFile({
          contents,
          directory,
          requestPermission: options?.requestPermission,
        });

        setAutoBackupStatus(`Saved ${nowIso().slice(0, 19).replace("T", " ")}`);
        return { ok: true };
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Auto-backup could not be written.";

        setAutoBackupStatus(message);
        return { error: message, ok: false };
      }
    },
    [exportBackup, isAppLocked, settings.appLock, settings.autoBackup],
  );

  useEffect(() => {
    if (!settings.autoBackup?.enabled || isLoading || isAppLocked) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      // Only the visible tab writes the single shared recovery file. A stale
      // background tab firing its own debounced backup would otherwise overwrite
      // that file with a snapshot missing another tab's writes.
      if (document.visibilityState !== "visible") {
        return;
      }

      void runAutoBackup();
    }, 2500);

    return () => window.clearTimeout(timeoutId);
  }, [
    exportBackup,
    isAppLocked,
    isLoading,
    runAutoBackup,
    settings.autoBackup?.enabled,
  ]);

  const importBackup = useCallback(
    async (backup: UrdfiBackup) => {
      if (backup.schemaVersion !== FINANCE_SCHEMA_VERSION) {
        return {
          error: `Backup is from data version ${backup.schemaVersion}; this app uses ${FINANCE_SCHEMA_VERSION}.`,
          ok: false,
        };
      }

      // Replace all data, but keep device-local credentials and lock settings.
      // They are dropped from the patch rather than re-sent from this tab's
      // React state: replaceAllData preserves whatever is on disk, so a
      // credential another tab registered meanwhile survives the import.
      // refresh() re-hydrates state from the rewritten store. The transaction is
      // atomic, so a failure rolls back rather than leaving a half-written DB.
      const importedSettings: FinanceSettingsPatch = {
        ...backup.data.settings,
      };
      delete importedSettings.appLock;
      delete importedSettings.autoBackup;
      delete importedSettings.receiptOcrApiKey;

      try {
        await replaceAllData({ ...backup.data, settings: importedSettings });
        await refresh();
      } catch (error) {
        return {
          error:
            error instanceof Error
              ? `Import failed: ${error.message}`
              : "Import failed: the backup could not be written.",
          ok: false,
        };
      }

      return { ok: true };
    },
    [refresh],
  );

  const wipeAll = useCallback(async () => {
    // The lock is wiped along with the data, so drop the encryption key too;
    // otherwise a stale key would encrypt fresh data with no way to unlock it.
    setRecordEncryptionKey(null);
    setIsAppUnlocked(false);
    await clearAllData();
    await refresh();
  }, [refresh]);

  const setupAppLock = useCallback(
    async (input: { idleTimeoutMinutes: number; passphrase: string }) => {
      const passphrase = normalizePassphrase(input.passphrase);

      if (passphrase.length < APP_LOCK_MIN_PASSPHRASE_LENGTH) {
        return {
          error: `Use at least ${APP_LOCK_MIN_PASSPHRASE_LENGTH} characters.`,
          ok: false,
        };
      }

      try {
        const now = nowIso();
        const appLock = await createAppLockSettings({
          idleTimeoutMinutes: input.idleTimeoutMinutes,
          now,
          passphrase,
        });
        const key = await deriveAppLockKey(passphrase, appLock.kdf);
        const archive = await loadReceiptArchive();
        const snapshot = await loadFinanceSnapshot();

        // Rewrite existing plaintext data directly into encrypted stores under
        // the new key. This avoids a transient plaintext settings/API-key write;
        // the API key is re-sent so it is sealed under the new key rather than
        // left in the clear.
        setRecordEncryptionKey(key);

        const nextSettings = await replaceAllData({
          ...snapshot,
          ...archive,
          settings: { appLock, receiptOcrApiKey: settings.receiptOcrApiKey },
        });

        setSettings(nextSettings);
        setIsAppUnlocked(true);
        setAppLockError(null);

        return { ok: true };
      } catch (error) {
        // The key was set before replaceAllData ran. If that write failed the
        // salt was never persisted, so drop the key rather than leave it live —
        // otherwise a later save would encrypt records under a salt that can
        // never be re-derived, permanently orphaning them.
        setRecordEncryptionKey(null);

        return {
          error:
            error instanceof Error
              ? error.message
              : "App lock could not be enabled.",
          ok: false,
        };
      }
    },
    [settings],
  );

  const unlockApp = useCallback(
    async (input: { passphrase: string }) => {
      const passphrase = normalizePassphrase(input.passphrase);

      if (!settings.appLock?.enabled) {
        setIsAppUnlocked(true);
        return { ok: true };
      }

      const key = await unlockAppLockKey(passphrase, settings.appLock);

      if (!key) {
        const message = "Passphrase did not match.";
        setAppLockError(message);

        return { error: message, ok: false };
      }

      // Hold the key so reads can decrypt and writes re-encrypt this session.
      setRecordEncryptionKey(key);
      setIsAppUnlocked(true);
      setAppLockError(null);
      await refresh({ unlocked: true });

      return { ok: true };
    },
    [refresh, settings.appLock],
  );

  const unlockAppWithWebAuthn = useCallback(async () => {
    if (!settings.appLock?.enabled || !settings.appLock.webAuthn) {
      return { error: "Biometric unlock is not configured.", ok: false };
    }

    try {
      const key = await unlockAppLockKeyWithWebAuthn(settings.appLock);

      if (!key) {
        const message = "Biometric unlock failed.";
        setAppLockError(message);
        return { error: message, ok: false };
      }

      setRecordEncryptionKey(key);
      setIsAppUnlocked(true);
      setAppLockError(null);
      await refresh({ unlocked: true });

      return { ok: true };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Biometric unlock failed.";
      setAppLockError(message);
      return { error: message, ok: false };
    }
  }, [refresh, settings.appLock]);

  const setupWebAuthnUnlock = useCallback(
    async (input: { passphrase: string }) => {
      const passphrase = normalizePassphrase(input.passphrase);

      if (!settings.appLock?.enabled) {
        return { error: "Set up the passphrase lock first.", ok: false };
      }

      const key = await unlockAppLockKey(passphrase, settings.appLock);

      if (!key) {
        return { error: "Passphrase did not match.", ok: false };
      }

      try {
        const now = nowIso();
        const webAuthn = await createWebAuthnUnlockSettings({
          appLock: settings.appLock,
          now,
          passphrase,
        });

        setRecordEncryptionKey(key);
        setIsAppUnlocked(true);
        setAppLockError(null);

        // Patch only the two app-lock fields this changes, and adopt what the
        // merge actually stored — sending the whole appLock from React state
        // would undo anything another tab wrote to it.
        setSettings(
          await patchSettings({ appLock: { updatedAt: now, webAuthn } }),
        );

        return { ok: true };
      } catch (error) {
        return {
          error:
            error instanceof Error
              ? error.message
              : "Biometric unlock could not be enabled.",
          ok: false,
        };
      }
    },
    [settings],
  );

  const clearWebAuthnUnlock = useCallback(async () => {
    if (!settings.appLock?.enabled) {
      return;
    }

    setSettings(
      await patchSettings({
        appLock: { updatedAt: nowIso(), webAuthn: null },
      }),
    );
  }, [settings.appLock?.enabled]);

  const updateAppLockIdleTimeout = useCallback(
    async (minutes: number) => {
      if (!settings.appLock?.enabled) {
        return;
      }

      setSettings(
        await patchSettings({
          appLock: {
            idleTimeoutMinutes: normalizeIdleTimeoutMinutes(minutes),
            updatedAt: nowIso(),
          },
        }),
      );
    },
    [settings.appLock?.enabled],
  );

  const addSource = useCallback(async (input: SourceInput) => {
    const timestamp = nowIso();
    const source: Source = {
      ...input,
      createdAt: timestamp,
      id: createId("src"),
      updatedAt: timestamp,
    };

    setSources((current) => [...current, source]);
    await saveSource(source);
  }, []);

  const updateSource = useCallback(
    async (id: string, input: SourceInput) => {
      const existing = sources.find((source) => source.id === id);

      if (!existing) {
        return;
      }

      const timestamp = nowIso();
      const next: Source = {
        ...existing,
        ...input,
        updatedAt: timestamp,
      };
      // Archiving or restoring a source carries its recurring rules with it (the
      // sources page Archive/Restore button and the form's Archived checkbox both
      // land here). Written in one transaction so the two can't disagree.
      const changedRules: RecurringRule[] =
        next.archived === existing.archived
          ? []
          : setSourceRulesArchived({
              archived: next.archived,
              rules: recurringRules,
              sourceId: id,
              timestamp,
            });
      const rulesById = new Map(changedRules.map((rule) => [rule.id, rule]));

      setSources((current) =>
        current.map((source) => (source.id === id ? next : source)),
      );

      if (changedRules.length > 0) {
        setRecurringRules((current) =>
          current.map((rule) => rulesById.get(rule.id) ?? rule),
        );
      }

      await applyRecordChangesAtomic({
        puts: [
          { record: next, store: "sources" },
          ...changedRules.map((record) => ({
            record,
            store: "recurringRules" as const,
          })),
        ],
      });
    },
    [recurringRules, sources],
  );

  const deleteSource = useCallback(
    async (id: string) => {
      // transaction.sourceId is required, so a source that still carries ledger
      // history cannot be removed without destroying money records — and
      // dropping only the source silently breaks balances while total-scope
      // reports keep counting the rows. Archive it instead (the sources page
      // already renders archived sources with a Restore action) and hard-delete
      // only a source nothing books against.
      const isReferenced =
        transactions.some(
          (transaction) =>
            transaction.sourceId === id ||
            transaction.destinationSourceId === id,
        ) || coverSettlements.some((settlement) => settlement.sourceId === id);

      if (isReferenced) {
        const existing = sources.find((source) => source.id === id);

        if (existing && !existing.archived) {
          const timestamp = nowIso();
          const next: Source = {
            ...existing,
            archived: true,
            updatedAt: timestamp,
          };
          // Same cascade updateSource applies: the rules that book into this
          // source are parked with it instead of staying live in Upcoming.
          const changedRules = setSourceRulesArchived({
            archived: true,
            rules: recurringRules,
            sourceId: id,
            timestamp,
          });
          const rulesById = new Map(
            changedRules.map((rule) => [rule.id, rule]),
          );

          setSources((current) =>
            current.map((source) => (source.id === id ? next : source)),
          );

          if (changedRules.length > 0) {
            setRecurringRules((current) =>
              current.map((rule) => rulesById.get(rule.id) ?? rule),
            );
          }

          await applyRecordChangesAtomic({
            puts: [
              { record: next, store: "sources" },
              ...changedRules.map((record) => ({
                record,
                store: "recurringRules" as const,
              })),
            ],
          });
        }

        return { archived: true };
      }

      // Nothing books against it, so the records that cannot exist without it
      // go too: a recurring rule would keep creating transactions in a dead
      // source, and a source-scoped budget would silently read zero forever.
      const staleRules = recurringRules.filter((rule) => rule.sourceId === id);
      const staleRuleIds = new Set(staleRules.map((rule) => rule.id));
      const staleOccurrences = recurringOccurrences.filter((record) =>
        staleRuleIds.has(record.ruleId),
      );
      const staleBudgets = budgets.filter(
        (budget) => budget.scope === "source" && budget.sourceId === id,
      );
      const staleBudgetIds = new Set(staleBudgets.map((budget) => budget.id));

      setSources((current) => current.filter((source) => source.id !== id));
      setRecurringRules((current) =>
        current.filter((rule) => !staleRuleIds.has(rule.id)),
      );
      setRecurringOccurrences((current) =>
        current.filter((record) => !staleRuleIds.has(record.ruleId)),
      );
      setBudgets((current) =>
        current.filter((budget) => !staleBudgetIds.has(budget.id)),
      );

      await deleteRecordsAtomic([
        { id, store: "sources" },
        ...staleRules.map((rule) => ({
          id: rule.id,
          store: "recurringRules" as const,
        })),
        ...staleOccurrences.map((record) => ({
          id: record.id,
          store: "recurringOccurrences" as const,
        })),
        ...staleBudgets.map((budget) => ({
          id: budget.id,
          store: "budgets" as const,
        })),
      ]);

      return { archived: false };
    },
    [
      budgets,
      coverSettlements,
      recurringOccurrences,
      recurringRules,
      sources,
      transactions,
    ],
  );

  const addCategory = useCallback(async (input: CategoryInput) => {
    const timestamp = nowIso();
    const category: Category = {
      ...input,
      createdAt: timestamp,
      id: createId("cat"),
      updatedAt: timestamp,
    };

    setCategories((current) => [...current, category]);
    await saveCategory(category);
  }, []);

  const updateCategory = useCallback(
    async (id: string, input: CategoryInput) => {
      const existing = categories.find((category) => category.id === id);

      if (!existing) {
        return;
      }

      const next: Category = {
        ...existing,
        ...input,
        updatedAt: nowIso(),
      };

      setCategories((current) =>
        current.map((category) => (category.id === id ? next : category)),
      );
      await saveCategory(next);
    },
    [categories],
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      // A rule that assigns this category exists only to point at it, so it
      // goes with the category — otherwise the auto-categorizer keeps stamping
      // the dead id onto new transactions. The optional categoryId on existing
      // transactions and recurring rules is cleared for the same reason: a
      // dangling id renders blank in reports and exports as a raw cat_… in CSV.
      const timestamp = nowIso();
      const staleRules = categoryRules.filter((rule) => rule.categoryId === id);
      const staleRuleIds = new Set(staleRules.map((rule) => rule.id));
      const changedTransactions = transactions
        .filter(
          (transaction) =>
            transaction.categoryId === id ||
            (transaction.learnedRuleId !== undefined &&
              staleRuleIds.has(transaction.learnedRuleId)),
        )
        .map((transaction) => ({
          ...transaction,
          categoryId:
            transaction.categoryId === id ? undefined : transaction.categoryId,
          learnedRuleId:
            transaction.learnedRuleId !== undefined &&
            staleRuleIds.has(transaction.learnedRuleId)
              ? undefined
              : transaction.learnedRuleId,
          updatedAt: timestamp,
        }));
      const changedRecurringRules = recurringRules
        .filter((rule) => rule.categoryId === id)
        .map((rule) => ({
          ...rule,
          categoryId: undefined,
          updatedAt: timestamp,
        }));
      const transactionsById = new Map(
        changedTransactions.map((transaction) => [transaction.id, transaction]),
      );
      const recurringRulesById = new Map(
        changedRecurringRules.map((rule) => [rule.id, rule]),
      );

      setCategories((current) =>
        current.filter((category) => category.id !== id),
      );
      setCategoryRules((current) =>
        current.filter((rule) => !staleRuleIds.has(rule.id)),
      );
      setTransactions((current) =>
        current.map(
          (transaction) => transactionsById.get(transaction.id) ?? transaction,
        ),
      );
      setRecurringRules((current) =>
        current.map((rule) => recurringRulesById.get(rule.id) ?? rule),
      );

      await applyRecordChangesAtomic({
        deletes: [
          { id, store: "categories" },
          ...staleRules.map((rule) => ({
            id: rule.id,
            store: "categoryRules" as const,
          })),
        ],
        puts: [
          ...changedTransactions.map((record) => ({
            record,
            store: "transactions" as const,
          })),
          ...changedRecurringRules.map((record) => ({
            record,
            store: "recurringRules" as const,
          })),
        ],
      });
    },
    [categoryRules, recurringRules, transactions],
  );

  const addBudget = useCallback(async (input: BudgetInput) => {
    const timestamp = nowIso();
    const budget: Budget = {
      ...input,
      createdAt: timestamp,
      id: createId("budget"),
      updatedAt: timestamp,
    };

    setBudgets((current) => [...current, budget]);
    await saveBudget(budget);
  }, []);

  const updateBudget = useCallback(
    async (id: string, input: BudgetInput) => {
      const existing = budgets.find((budget) => budget.id === id);

      if (!existing) {
        return;
      }

      const next: Budget = {
        ...existing,
        ...input,
        updatedAt: nowIso(),
      };

      setBudgets((current) =>
        current.map((budget) => (budget.id === id ? next : budget)),
      );
      await saveBudget(next);
    },
    [budgets],
  );

  const deleteBudget = useCallback(async (id: string) => {
    setBudgets((current) => current.filter((budget) => budget.id !== id));
    await deleteBudgetRecord(id);
  }, []);

  const refreshFxRate = useCallback(
    async (input: { baseCurrency: string; quoteCurrency: string }) => {
      const rateId = getFxRateId(input.baseCurrency, input.quoteCurrency);
      const cached = fxRates.find((rate) => rate.id === rateId);

      try {
        const rate = await fetchFxRate(input);

        setFxRates((current) => {
          if (current.some((item) => item.id === rate.id)) {
            return current.map((item) => (item.id === rate.id ? rate : item));
          }

          return [...current, rate];
        });
        await saveFxRate(rate);

        return rate;
      } catch (error) {
        if (cached) {
          return cached;
        }

        throw error;
      }
    },
    [fxRates],
  );

  const addRecurringRule = useCallback(async (input: RecurringRuleInput) => {
    const timestamp = nowIso();
    const rule: RecurringRule = {
      ...input,
      createdAt: timestamp,
      id: createId("rule"),
      updatedAt: timestamp,
    };

    setRecurringRules((current) => [...current, rule]);
    await saveRecurringRule(rule);
  }, []);

  const updateRecurringRule = useCallback(
    async (id: string, input: RecurringRuleInput) => {
      const existing = recurringRules.find((rule) => rule.id === id);

      if (!existing) {
        return;
      }

      const next: RecurringRule = {
        ...existing,
        ...input,
        updatedAt: nowIso(),
      };

      setRecurringRules((current) =>
        current.map((rule) => (rule.id === id ? next : rule)),
      );
      await saveRecurringRule(next);
    },
    [recurringRules],
  );

  const deleteRecurringRule = useCallback(
    async (id: string) => {
      const records = recurringOccurrences.filter(
        (record) => record.ruleId === id,
      );

      setRecurringRules((current) => current.filter((rule) => rule.id !== id));
      setRecurringOccurrences((current) =>
        current.filter((record) => record.ruleId !== id),
      );
      await Promise.all([
        deleteRecurringRuleRecord(id),
        ...records.map((record) => deleteRecurringOccurrenceRecord(record.id)),
      ]);
    },
    [recurringOccurrences],
  );

  const saveOccurrenceStatus = useCallback(
    async (input: {
      occurrenceDate: string;
      ruleId: string;
      status: "paid" | "skipped";
      transactionId?: string;
    }) => {
      const timestamp = nowIso();
      const existing = recurringOccurrences.find(
        (record) =>
          record.ruleId === input.ruleId &&
          record.occurrenceDate === input.occurrenceDate,
      );
      const record: RecurringOccurrenceRecord = existing
        ? {
            ...existing,
            status: input.status,
            transactionId: input.transactionId,
            updatedAt: timestamp,
          }
        : {
            createdAt: timestamp,
            id: createId("occ"),
            occurrenceDate: input.occurrenceDate,
            ruleId: input.ruleId,
            status: input.status,
            transactionId: input.transactionId,
            updatedAt: timestamp,
          };

      setRecurringOccurrences((current) =>
        existing
          ? current.map((item) => (item.id === record.id ? record : item))
          : [...current, record],
      );
      await saveRecurringOccurrence(record);

      return record;
    },
    [recurringOccurrences],
  );

  const addPerson = useCallback(async (input: PersonInput) => {
    const timestamp = nowIso();
    const person: Person = {
      ...input,
      createdAt: timestamp,
      id: createId("person"),
      updatedAt: timestamp,
    };

    setPeople((current) => [...current, person]);
    await savePerson(person);
  }, []);

  const updatePerson = useCallback(
    async (id: string, input: PersonInput) => {
      const existing = people.find((person) => person.id === id);

      if (!existing) {
        return;
      }

      const next: Person = {
        ...existing,
        ...input,
        updatedAt: nowIso(),
      };

      setPeople((current) =>
        current.map((person) => (person.id === id ? next : person)),
      );
      await savePerson(next);
    },
    [people],
  );

  const deletePerson = useCallback(
    async (id: string) => {
      // Cover rows carry a denormalized personName, so clearing the dead
      // personId is the whole cascade: the split and its settlements stay
      // readable, they just stop pointing at a person who no longer exists.
      const timestamp = nowIso();
      const changedParticipants = coverParticipants
        .filter((participant) => participant.personId === id)
        .map((participant) => ({
          ...participant,
          personId: undefined,
          updatedAt: timestamp,
        }));
      const changedSettlements = coverSettlements
        .filter((settlement) => settlement.personId === id)
        .map((settlement) => ({
          ...settlement,
          personId: undefined,
          updatedAt: timestamp,
        }));
      const participantsById = new Map(
        changedParticipants.map((participant) => [participant.id, participant]),
      );
      const settlementsById = new Map(
        changedSettlements.map((settlement) => [settlement.id, settlement]),
      );

      setPeople((current) => current.filter((person) => person.id !== id));
      setCoverParticipants((current) =>
        current.map(
          (participant) => participantsById.get(participant.id) ?? participant,
        ),
      );
      setCoverSettlements((current) =>
        current.map(
          (settlement) => settlementsById.get(settlement.id) ?? settlement,
        ),
      );

      await applyRecordChangesAtomic({
        deletes: [{ id, store: "people" }],
        puts: [
          ...changedParticipants.map((record) => ({
            record,
            store: "coverParticipants" as const,
          })),
          ...changedSettlements.map((record) => ({
            record,
            store: "coverSettlements" as const,
          })),
        ],
      });
    },
    [coverParticipants, coverSettlements],
  );

  const learnCategoryRule = useCallback(
    async (title: string, categoryId: string) => {
      const matchText = normalizeRuleText(title);

      if (!matchText || !categoryId) {
        return undefined;
      }

      const timestamp = nowIso();
      const existing = categoryRules.find(
        (rule) => normalizeRuleText(rule.matchText) === matchText,
      );
      const rule: CategoryRule = existing
        ? {
            ...existing,
            categoryId,
            useCount: existing.useCount + 1,
            updatedAt: timestamp,
          }
        : {
            categoryId,
            createdAt: timestamp,
            id: createId("rule"),
            matchText,
            updatedAt: timestamp,
            useCount: 1,
          };

      setCategoryRules((current) => {
        if (existing) {
          return current.map((item) => (item.id === rule.id ? rule : item));
        }

        return [...current, rule];
      });
      await saveCategoryRule(rule);

      return rule.id;
    },
    [categoryRules],
  );

  const addTransaction = useCallback(
    async (
      input: TransactionInput,
      options: { learnCategory?: boolean } = {},
    ) => {
      const timestamp = nowIso();
      const learnedRuleId =
        options.learnCategory !== false && input.categoryId
          ? await learnCategoryRule(input.title, input.categoryId)
          : undefined;
      const transaction: Transaction = {
        ...input,
        createdAt: timestamp,
        id: createId("txn"),
        learnedRuleId,
        updatedAt: timestamp,
      };

      setTransactions((current) => [...current, transaction]);
      await saveTransaction(transaction);

      return transaction;
    },
    [learnCategoryRule],
  );

  const updateTransaction = useCallback(
    async (
      id: string,
      input: TransactionInput,
      options: { learnCategory?: boolean } = {},
    ) => {
      const existing = transactions.find(
        (transaction) => transaction.id === id,
      );

      if (!existing) {
        return;
      }

      const learnedRuleId =
        options.learnCategory !== false && input.categoryId
          ? await learnCategoryRule(input.title, input.categoryId)
          : existing.learnedRuleId;
      const next: Transaction = {
        ...existing,
        ...input,
        learnedRuleId,
        updatedAt: nowIso(),
      };

      setTransactions((current) =>
        current.map((transaction) =>
          transaction.id === id ? next : transaction,
        ),
      );
      await saveTransaction(next);
    },
    [learnCategoryRule, transactions],
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      // Cascade to the linked receipt archive; otherwise the encrypted scan and
      // image blobs orphan (persisting "deleted" photos and re-exporting into
      // every backup forever).
      const existing = transactions.find(
        (transaction) => transaction.id === id,
      );
      const receiptScanId = existing?.receiptScanId;
      // A recurring occurrence booked by this transaction goes back to
      // scheduled, which is exactly the absence of a record: leaving it "paid"
      // with a dead transactionId hides it from Upcoming and trips the
      // idempotency guard in markRecurringOccurrencePaid, so the occurrence
      // could never be re-booked.
      const bookedOccurrences = recurringOccurrences.filter(
        (record) => record.transactionId === id,
      );

      setTransactions((current) =>
        current.filter((transaction) => transaction.id !== id),
      );
      setRecurringOccurrences((current) =>
        current.filter((record) => record.transactionId !== id),
      );

      const imageIds = receiptScanId
        ? await findReceiptImageIds([receiptScanId])
        : [];

      await deleteRecordsAtomic([
        { id, store: "transactions" },
        ...(receiptScanId
          ? [{ id: receiptScanId, store: "receiptScans" as const }]
          : []),
        ...imageIds.map((imageId) => ({
          id: imageId,
          store: "receiptImages" as const,
        })),
        ...bookedOccurrences.map((record) => ({
          id: record.id,
          store: "recurringOccurrences" as const,
        })),
      ]);
    },
    [recurringOccurrences, transactions],
  );

  const bulkDeleteTransactions = useCallback(
    async (ids: string[]) => {
      const selected = new Set(ids);
      const receiptScanIds = transactions
        .filter((transaction) => selected.has(transaction.id))
        .map((transaction) => transaction.receiptScanId)
        .filter((value): value is string => Boolean(value));
      // Same reasoning as deleteTransaction: the occurrences these rows booked
      // revert to scheduled instead of dangling at "paid".
      const isBookedByDeleted = (record: RecurringOccurrenceRecord) =>
        record.transactionId !== undefined &&
        selected.has(record.transactionId);
      const bookedOccurrences = recurringOccurrences.filter(isBookedByDeleted);

      setTransactions((current) =>
        current.filter((transaction) => !selected.has(transaction.id)),
      );
      setRecurringOccurrences((current) =>
        current.filter((record) => !isBookedByDeleted(record)),
      );

      const imageIds = await findReceiptImageIds(receiptScanIds);

      await deleteRecordsAtomic([
        ...ids.map((id) => ({ id, store: "transactions" as const })),
        ...receiptScanIds.map((scanId) => ({
          id: scanId,
          store: "receiptScans" as const,
        })),
        ...imageIds.map((imageId) => ({
          id: imageId,
          store: "receiptImages" as const,
        })),
        ...bookedOccurrences.map((record) => ({
          id: record.id,
          store: "recurringOccurrences" as const,
        })),
      ]);
    },
    [recurringOccurrences, transactions],
  );

  const bulkUpdateTransactions = useCallback(
    async (ids: string[], patch: TransactionPatch) => {
      const selected = new Set(ids);
      const timestamp = nowIso();
      // If the source changes (and currency isn't explicitly set), re-derive
      // currency from the new source so stored transaction.currency doesn't go
      // stale — budget and FX bucketing key off it.
      const nextSource =
        patch.sourceId !== undefined
          ? sources.find((source) => source.id === patch.sourceId)
          : undefined;
      const nextTransactions = transactions.map((transaction) =>
        selected.has(transaction.id)
          ? {
              ...transaction,
              ...patch,
              currency:
                patch.currency ??
                (nextSource ? nextSource.currency : transaction.currency),
              updatedAt: timestamp,
            }
          : transaction,
      );
      const changed = nextTransactions.filter((transaction) =>
        selected.has(transaction.id),
      );

      setTransactions(nextTransactions);
      await Promise.all(
        changed.map((transaction) => saveTransaction(transaction)),
      );
    },
    [sources, transactions],
  );

  const skipRecurringOccurrence = useCallback(
    async (input: { occurrenceDate: string; ruleId: string }) => {
      await saveOccurrenceStatus({
        ...input,
        status: "skipped",
      });
    },
    [saveOccurrenceStatus],
  );

  // In-flight (ruleId::occurrenceDate) keys, held synchronously across the async
  // save so a double-click can't create two paid transactions for one occurrence.
  const paidOccurrenceLock = useRef<Set<string>>(new Set());
  const markRecurringOccurrencePaid = useCallback(
    async (input: { occurrenceDate: string; ruleId: string }) => {
      const rule = recurringRules.find((item) => item.id === input.ruleId);

      if (!rule) {
        return;
      }

      // Idempotency: if this occurrence already has a paid transaction, don't
      // materialize a duplicate (guards double-clicks / repeated catch-up). The
      // React-state guard below reads a closure snapshot, so two fast clicks
      // both pass it before either save lands; a synchronous in-flight lock on
      // (ruleId, occurrenceDate) closes that window.
      const lockKey = `${input.ruleId}::${input.occurrenceDate}`;

      if (paidOccurrenceLock.current.has(lockKey)) {
        return;
      }

      const existingOccurrence = recurringOccurrences.find(
        (record) =>
          record.ruleId === input.ruleId &&
          record.occurrenceDate === input.occurrenceDate,
      );

      if (
        existingOccurrence?.status === "paid" &&
        existingOccurrence.transactionId
      ) {
        return;
      }

      paidOccurrenceLock.current.add(lockKey);

      const timestamp = nowIso();
      const transaction: Transaction = {
        amount: rule.amount,
        categoryId: rule.categoryId,
        createdAt: timestamp,
        currency: rule.currency,
        date: input.occurrenceDate,
        id: createId("txn"),
        notes: rule.notes || undefined,
        photos: [],
        sourceId: rule.sourceId,
        tags: Array.from(
          new Set([
            ...rule.tags,
            "recurring",
            ...(rule.subscription ? ["subscription"] : []),
          ]),
        ),
        title: rule.title,
        type: rule.transactionType,
        updatedAt: timestamp,
      };
      const occurrence: RecurringOccurrenceRecord = existingOccurrence
        ? {
            ...existingOccurrence,
            status: "paid",
            transactionId: transaction.id,
            updatedAt: timestamp,
          }
        : {
            createdAt: timestamp,
            id: createId("occ"),
            occurrenceDate: input.occurrenceDate,
            ruleId: input.ruleId,
            status: "paid",
            transactionId: transaction.id,
            updatedAt: timestamp,
          };

      try {
        await saveRecurringOccurrenceWithTransaction({
          occurrence,
          transaction,
        });
      } finally {
        paidOccurrenceLock.current.delete(lockKey);
      }

      setTransactions((current) => [...current, transaction]);
      setRecurringOccurrences((current) =>
        existingOccurrence
          ? current.map((item) =>
              item.id === occurrence.id ? occurrence : item,
            )
          : [...current, occurrence],
      );
    },
    [recurringOccurrences, recurringRules],
  );

  const addReceiptExpense = useCallback(
    async (input: ReceiptExpenseInput) => {
      const timestamp = nowIso();
      const scanId = createId("scan");
      const transactionId = createId("txn");
      const receiptImages: ReceiptImage[] = input.images.map((image) => ({
        ...image,
        scanId,
      }));
      const transaction: Transaction = {
        ...createTransactionFromReceipt({
          categoryId: input.categoryId,
          date: input.date,
          photos: input.photos,
          receiptScanId: scanId,
          scan: input.scan,
          // Enforce "a transaction is denominated in its source's currency" on
          // every receipt path, not just the scan page's own guard: /tools/ocr
          // saves through here too and has no pre-submit check of its own.
          sourceCurrency: sources.find(
            (source) => source.id === input.sourceId,
          )?.currency,
          sourceId: input.sourceId,
        }),
        createdAt: timestamp,
        id: transactionId,
        learnedRuleId: undefined,
        updatedAt: timestamp,
      };
      const receiptScan = {
        createdAt: timestamp,
        id: scanId,
        parserVersion: input.parserVersion,
        rawModelResponse: input.rawModelResponse,
        result: input.scan,
        transactionId,
        updatedAt: timestamp,
      };
      const coverInput =
        input.createCover && input.scan.memberTotals.length > 0
          ? createCoverFromReceipt({
              date: input.date,
              meName: input.meName || undefined,
              people,
              scan: input.scan,
              transactionId,
            })
          : undefined;
      const cover: CoverExpense | undefined = coverInput
        ? {
            createdAt: timestamp,
            currency: coverInput.currency,
            date: coverInput.date,
            id: createId("cover"),
            reminderDays: coverInput.reminderDays,
            title: coverInput.title,
            totalAmount: coverInput.totalAmount,
            transactionId,
            updatedAt: timestamp,
          }
        : undefined;
      const coverParticipants: CoverParticipant[] =
        cover && coverInput
          ? coverInput.participants.map((participant) => ({
              ...participant,
              coverExpenseId: cover.id,
              createdAt: timestamp,
              id: createId("part"),
              updatedAt: timestamp,
            }))
          : [];

      await saveReceiptExpense({
        cover,
        coverParticipants,
        receiptImages,
        receiptScan,
        transaction,
      });
      setTransactions((current) => [...current, transaction]);

      if (cover) {
        setCoverExpenses((current) => [...current, cover]);
        setCoverParticipants((current) => [...current, ...coverParticipants]);
      }

      return { cover, transaction };
    },
    [people, sources],
  );

  const addCoverExpense = useCallback(async (input: CoverExpenseInput) => {
    const timestamp = nowIso();
    const { participants, ...coverInput } = input;
    const cover: CoverExpense = {
      ...coverInput,
      createdAt: timestamp,
      id: createId("cover"),
      updatedAt: timestamp,
    };
    const coverParticipants: CoverParticipant[] = participants.map(
      (participant) => ({
        ...participant,
        coverExpenseId: cover.id,
        createdAt: timestamp,
        id: createId("part"),
        updatedAt: timestamp,
      }),
    );

    await saveCoverExpenseWithParticipants({
      cover,
      participants: coverParticipants,
    });
    setCoverExpenses((current) => [...current, cover]);
    setCoverParticipants((current) => [...current, ...coverParticipants]);
  }, []);

  const deleteCoverExpense = useCallback(
    async (id: string) => {
      const participants = coverParticipants.filter(
        (participant) => participant.coverExpenseId === id,
      );
      const participantIds = new Set(
        participants.map((participant) => participant.id),
      );
      const settlements = coverSettlements.filter(
        (settlement) =>
          settlement.coverExpenseId === id ||
          participantIds.has(settlement.participantId),
      );
      // Each settlement booked an income transaction; remove those too, or they
      // dangle with a dead transactionId once the cover is gone.
      const settlementTransactionIds = new Set(
        settlements
          .map((settlement) => settlement.transactionId)
          .filter((value): value is string => Boolean(value)),
      );

      setCoverExpenses((current) => current.filter((cover) => cover.id !== id));
      setCoverParticipants((current) =>
        current.filter((participant) => participant.coverExpenseId !== id),
      );
      setCoverSettlements((current) =>
        current.filter(
          (settlement) =>
            settlement.coverExpenseId !== id &&
            !participantIds.has(settlement.participantId),
        ),
      );
      setTransactions((current) =>
        current.filter(
          (transaction) => !settlementTransactionIds.has(transaction.id),
        ),
      );
      await deleteRecordsAtomic([
        { id, store: "coverExpenses" },
        ...participants.map((participant) => ({
          id: participant.id,
          store: "coverParticipants" as const,
        })),
        ...settlements.map((settlement) => ({
          id: settlement.id,
          store: "coverSettlements" as const,
        })),
        ...Array.from(settlementTransactionIds).map((transactionId) => ({
          id: transactionId,
          store: "transactions" as const,
        })),
      ]);
    },
    [coverParticipants, coverSettlements],
  );

  const settleCoverParticipant = useCallback(
    async (input: CoverSettlementInput) => {
      const cover = coverExpenses.find(
        (item) => item.id === input.coverExpenseId,
      );
      const participant = coverParticipants.find(
        (item) => item.id === input.participantId,
      );

      if (!cover || !participant || input.amount <= 0) {
        return;
      }

      const timestamp = nowIso();
      const transaction: Transaction = {
        amount: input.amount,
        createdAt: timestamp,
        currency: cover.currency,
        date: input.date,
        id: createId("txn"),
        notes:
          input.notes ??
          `Cover settlement for ${cover.title} from ${participant.personName}.`,
        photos: [],
        sourceId: input.sourceId,
        tags: ["cover", "settlement"],
        title: `${participant.personName} paid back ${cover.title}`,
        type: "income",
        updatedAt: timestamp,
      };
      const settlement: CoverSettlement = {
        ...input,
        createdAt: timestamp,
        currency: cover.currency,
        id: createId("settlement"),
        personId: participant.personId,
        personName: participant.personName,
        transactionId: transaction.id,
        updatedAt: timestamp,
      };

      await saveCoverSettlementWithTransaction({
        settlement,
        transaction,
      });
      setTransactions((current) => [...current, transaction]);
      setCoverSettlements((current) => [...current, settlement]);
    },
    [coverExpenses, coverParticipants],
  );

  const seedCategories = useCallback(async () => {
    const seeded = createStarterCategories();
    setCategories(seeded);
    await saveCategories(seeded);
  }, []);

  const setupFirstRun = useCallback(
    async (input: FirstRunInput) => {
      const passphrase = normalizePassphrase(input.passphrase);

      if (passphrase.length < APP_LOCK_MIN_PASSPHRASE_LENGTH) {
        return {
          error: `Use at least ${APP_LOCK_MIN_PASSPHRASE_LENGTH} characters.`,
          ok: false,
        };
      }

      const timestamp = nowIso();
      const source: Source = {
        ...input.source,
        createdAt: timestamp,
        id: createId("src"),
        updatedAt: timestamp,
      };
      const seeded =
        categories.length > 0 ? categories : createStarterCategories();

      try {
        const appLock = await createAppLockSettings({
          idleTimeoutMinutes: input.idleTimeoutMinutes,
          now: timestamp,
          passphrase,
        });
        const key = await deriveAppLockKey(passphrase, appLock.kdf);
        let nextSettings: FinanceSettings;

        setRecordEncryptionKey(key);

        try {
          // One atomic, fully-encrypted write of the starter data. If it throws,
          // the transaction rolls back (no salt persisted) and we drop the key
          // below so no later save can encrypt under an unpersisted salt.
          nextSettings = await replaceAllData({
            budgets: [],
            categories: seeded,
            categoryRules: [],
            coverExpenses: [],
            coverParticipants: [],
            coverSettlements: [],
            fxRates: [],
            people: [],
            recurringOccurrences: [],
            recurringRules: [],
            settings: {
              appLock,
              firstRunComplete: true,
              primaryCurrency: input.primaryCurrency,
            },
            sources: [source],
            transactions: [],
          });
        } catch (error) {
          setRecordEncryptionKey(null);
          throw error;
        }

        setSettings(nextSettings);
        setSources((current) => [...current, source]);
        setCategories(seeded);
        setIsAppUnlocked(true);
        setAppLockError(null);

        return { ok: true };
      } catch (error) {
        return {
          error:
            error instanceof Error
              ? error.message
              : "UrdFi setup could not be saved.",
          ok: false,
        };
      }
    },
    [categories],
  );

  const value = useMemo<FinanceContextValue>(
    () => ({
      addBudget,
      addCategory,
      addCoverExpense,
      addPerson,
      addReceiptExpense,
      addRecurringRule,
      addSource,
      addTransaction,
      appLockError,
      autoBackupStatus,
      bulkDeleteTransactions,
      bulkUpdateTransactions,
      budgets,
      categories,
      categoryRules,
      coverExpenses,
      coverParticipants,
      coverSettlements,
      deleteBudget,
      deleteCategory,
      deleteCoverExpense,
      deletePerson,
      deleteRecurringRule,
      deleteSource,
      deleteTransaction,
      clearWebAuthnUnlock,
      error,
      exportBackup,
      fxRates,
      importBackup,
      isAppLockEnabled,
      isAppLocked,
      isFirstRun: !settings.firstRunComplete,
      isLoading,
      isSecuritySetupRequired,
      lockApp,
      markRecurringOccurrencePaid,
      people,
      refresh,
      refreshFxRate,
      runAutoBackup,
      recurringOccurrences,
      recurringRules,
      seedCategories,
      settleCoverParticipant,
      settings,
      setupAppLock,
      setupWebAuthnUnlock,
      skipRecurringOccurrence,
      setupFirstRun,
      sources,
      transactions,
      unlockApp,
      unlockAppWithWebAuthn,
      updateAppLockIdleTimeout,
      updateBudget,
      updateCategory,
      updatePerson,
      updateRecurringRule,
      updateSettings,
      updateSource,
      updateTransaction,
      wipeAll,
    }),
    [
      addBudget,
      addCategory,
      addCoverExpense,
      addPerson,
      addReceiptExpense,
      addRecurringRule,
      addSource,
      addTransaction,
      appLockError,
      autoBackupStatus,
      bulkDeleteTransactions,
      bulkUpdateTransactions,
      budgets,
      categories,
      categoryRules,
      coverExpenses,
      coverParticipants,
      coverSettlements,
      deleteBudget,
      deleteCategory,
      deleteCoverExpense,
      deletePerson,
      deleteRecurringRule,
      deleteSource,
      deleteTransaction,
      clearWebAuthnUnlock,
      error,
      exportBackup,
      fxRates,
      importBackup,
      isAppLockEnabled,
      isAppLocked,
      isLoading,
      isSecuritySetupRequired,
      lockApp,
      markRecurringOccurrencePaid,
      people,
      refresh,
      refreshFxRate,
      runAutoBackup,
      recurringOccurrences,
      recurringRules,
      seedCategories,
      settleCoverParticipant,
      settings,
      setupAppLock,
      setupWebAuthnUnlock,
      skipRecurringOccurrence,
      setupFirstRun,
      sources,
      transactions,
      unlockApp,
      unlockAppWithWebAuthn,
      updateAppLockIdleTimeout,
      updateBudget,
      updateCategory,
      updatePerson,
      updateRecurringRule,
      updateSettings,
      updateSource,
      updateTransaction,
      wipeAll,
    ],
  );

  return (
    <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
  );
}

export function useFinance() {
  const context = useContext(FinanceContext);

  if (!context) {
    throw new Error("useFinance must be used inside FinanceProvider");
  }

  return context;
}
