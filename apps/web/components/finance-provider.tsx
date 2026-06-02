"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { hexToHslTriplet } from "@/lib/colors";
import { normalizeRuleText } from "@/lib/finance/auto-categorize";
import {
  DEFAULT_SETTINGS,
  createStarterCategories,
} from "@/lib/finance/defaults";
import {
  deleteCategoryRecord,
  deleteSourceRecord,
  deleteTransactionRecord,
  loadFinanceSnapshot,
  saveCategories,
  saveCategory,
  saveCategoryRule,
  saveSettings,
  saveSource,
  saveTransaction,
} from "@/lib/finance/indexed-db";
import type {
  Category,
  CategoryInput,
  CategoryRule,
  FinanceSettings,
  Source,
  SourceInput,
  Transaction,
  TransactionInput,
  TransactionPatch,
} from "@/lib/finance/types";
import { createId, nowIso } from "@/lib/id";

type FirstRunInput = {
  primaryCurrency: string;
  source: SourceInput;
};

type FinanceContextValue = {
  addCategory: (input: CategoryInput) => Promise<void>;
  addSource: (input: SourceInput) => Promise<void>;
  addTransaction: (
    input: TransactionInput,
    options?: { learnCategory?: boolean },
  ) => Promise<void>;
  categories: Category[];
  categoryRules: CategoryRule[];
  bulkDeleteTransactions: (ids: string[]) => Promise<void>;
  bulkUpdateTransactions: (
    ids: string[],
    patch: TransactionPatch,
  ) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  deleteSource: (id: string) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  error: string | null;
  isFirstRun: boolean;
  isLoading: boolean;
  refresh: () => Promise<void>;
  seedCategories: () => Promise<void>;
  settings: FinanceSettings;
  setupFirstRun: (input: FirstRunInput) => Promise<void>;
  sources: Source[];
  transactions: Transaction[];
  updateCategory: (id: string, input: CategoryInput) => Promise<void>;
  updateSettings: (settings: Partial<FinanceSettings>) => Promise<void>;
  updateSource: (id: string, input: SourceInput) => Promise<void>;
  updateTransaction: (
    id: string,
    input: TransactionInput,
    options?: { learnCategory?: boolean },
  ) => Promise<void>;
};

const FinanceContext = createContext<FinanceContextValue | null>(null);

function applyTheme(settings: FinanceSettings) {
  const root = document.documentElement;
  const preferredDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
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
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const snapshot = await loadFinanceSnapshot();
      setSettings(snapshot.settings);
      setSources(snapshot.sources);
      setCategories(snapshot.categories);
      setTransactions(snapshot.transactions);
      setCategoryRules(snapshot.categoryRules);
    } catch {
      setError("Local storage is unavailable.");
    } finally {
      setIsLoading(false);
    }
  }, []);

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

  const updateSettings = useCallback(
    async (partial: Partial<FinanceSettings>) => {
      const next = {
        ...settings,
        ...partial,
      };

      setSettings(next);
      await saveSettings(next);
    },
    [settings],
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

      const next: Source = {
        ...existing,
        ...input,
        updatedAt: nowIso(),
      };

      setSources((current) =>
        current.map((source) => (source.id === id ? next : source)),
      );
      await saveSource(next);
    },
    [sources],
  );

  const deleteSource = useCallback(async (id: string) => {
    setSources((current) => current.filter((source) => source.id !== id));
    await deleteSourceRecord(id);
  }, []);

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

  const deleteCategory = useCallback(async (id: string) => {
    setCategories((current) => current.filter((category) => category.id !== id));
    await deleteCategoryRecord(id);
  }, []);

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
    },
    [learnCategoryRule],
  );

  const updateTransaction = useCallback(
    async (
      id: string,
      input: TransactionInput,
      options: { learnCategory?: boolean } = {},
    ) => {
      const existing = transactions.find((transaction) => transaction.id === id);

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

  const deleteTransaction = useCallback(async (id: string) => {
    setTransactions((current) =>
      current.filter((transaction) => transaction.id !== id),
    );
    await deleteTransactionRecord(id);
  }, []);

  const bulkDeleteTransactions = useCallback(async (ids: string[]) => {
    const selected = new Set(ids);

    setTransactions((current) =>
      current.filter((transaction) => !selected.has(transaction.id)),
    );
    await Promise.all(ids.map((id) => deleteTransactionRecord(id)));
  }, []);

  const bulkUpdateTransactions = useCallback(
    async (ids: string[], patch: TransactionPatch) => {
      const selected = new Set(ids);
      const timestamp = nowIso();
      const nextTransactions = transactions.map((transaction) =>
        selected.has(transaction.id)
          ? {
              ...transaction,
              ...patch,
              updatedAt: timestamp,
            }
          : transaction,
      );
      const changed = nextTransactions.filter((transaction) =>
        selected.has(transaction.id),
      );

      setTransactions(nextTransactions);
      await Promise.all(changed.map((transaction) => saveTransaction(transaction)));
    },
    [transactions],
  );

  const seedCategories = useCallback(async () => {
    const seeded = createStarterCategories();
    setCategories(seeded);
    await saveCategories(seeded);
  }, []);

  const setupFirstRun = useCallback(
    async (input: FirstRunInput) => {
      const timestamp = nowIso();
      const source: Source = {
        ...input.source,
        createdAt: timestamp,
        id: createId("src"),
        updatedAt: timestamp,
      };
      const seeded = categories.length > 0 ? categories : createStarterCategories();
      const nextSettings: FinanceSettings = {
        ...settings,
        firstRunComplete: true,
        primaryCurrency: input.primaryCurrency,
      };

      setSettings(nextSettings);
      setSources((current) => [...current, source]);
      setCategories(seeded);

      await Promise.all([
        saveSettings(nextSettings),
        saveSource(source),
        categories.length > 0 ? Promise.resolve() : saveCategories(seeded),
      ]);
    },
    [categories, settings],
  );

  const value = useMemo<FinanceContextValue>(
    () => ({
      addCategory,
      addSource,
      addTransaction,
      bulkDeleteTransactions,
      bulkUpdateTransactions,
      categories,
      categoryRules,
      deleteCategory,
      deleteSource,
      deleteTransaction,
      error,
      isFirstRun: !settings.firstRunComplete,
      isLoading,
      refresh,
      seedCategories,
      settings,
      setupFirstRun,
      sources,
      transactions,
      updateCategory,
      updateSettings,
      updateSource,
      updateTransaction,
    }),
    [
      addCategory,
      addSource,
      addTransaction,
      bulkDeleteTransactions,
      bulkUpdateTransactions,
      categories,
      categoryRules,
      deleteCategory,
      deleteSource,
      deleteTransaction,
      error,
      isLoading,
      refresh,
      seedCategories,
      settings,
      setupFirstRun,
      sources,
      transactions,
      updateCategory,
      updateSettings,
      updateSource,
      updateTransaction,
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
