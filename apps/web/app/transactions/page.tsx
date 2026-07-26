"use client";

import {
  Camera,
  CheckSquare,
  Edit3,
  ImagePlus,
  Plus,
  ReceiptText,
  RefreshCcw,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { useFinance } from "@/components/finance-provider";
import { AppIcon, IconBadge } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney, parseAmount } from "@/lib/currency";
import { formatDateOnly } from "@/lib/format-date";
import { findCategoryRule } from "@/lib/finance/auto-categorize";
import type {
  Category,
  Source,
  Transaction,
  TransactionInput,
  TransactionPhoto,
  TransactionType,
} from "@/lib/finance/types";
import {
  convertAmount,
  getFxRateLookup,
  roundCurrencyAmount,
} from "@/lib/fx/rates";
import { createId, nowIso } from "@/lib/id";
import { cn } from "@/lib/utils";

type CoreTransactionType = Extract<
  TransactionType,
  "expense" | "income" | "transfer" | "refund" | "correction"
>;

type TransactionFormState = {
  amount: string;
  categoryId: string;
  date: string;
  destinationAmount: string;
  destinationSourceId: string;
  learnCategory: boolean;
  notes: string;
  photos: TransactionPhoto[];
  sourceId: string;
  tagsText: string;
  title: string;
  type: CoreTransactionType;
};

type TransactionFilters = {
  categoryId: string;
  fromDate: string;
  query: string;
  sourceId: string;
  tag: string;
  toDate: string;
  type: string;
};

const CORE_TYPES: Array<{ label: string; value: CoreTransactionType }> = [
  { label: "Expense", value: "expense" },
  { label: "Income", value: "income" },
  { label: "Transfer", value: "transfer" },
  { label: "Refund", value: "refund" },
  { label: "Correction", value: "correction" },
];

const TYPE_LABELS: Record<CoreTransactionType, string> = {
  correction: "Correction",
  expense: "Expense",
  income: "Income",
  refund: "Refund",
  transfer: "Transfer",
};

function todayInputValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());

  return date.toISOString().slice(0, 10);
}

function createEmptyForm(source?: Source): TransactionFormState {
  return {
    amount: "",
    categoryId: "",
    date: todayInputValue(),
    destinationAmount: "",
    destinationSourceId: "",
    learnCategory: true,
    notes: "",
    photos: [],
    sourceId: source?.id ?? "",
    tagsText: "",
    title: "",
    type: "expense",
  };
}

function transactionToForm(transaction: Transaction): TransactionFormState {
  return {
    amount: String(transaction.amount),
    categoryId: transaction.categoryId ?? "",
    date: transaction.date.slice(0, 10),
    destinationAmount:
      transaction.destinationAmount === undefined
        ? ""
        : String(transaction.destinationAmount),
    destinationSourceId: transaction.destinationSourceId ?? "",
    learnCategory: true,
    notes: transaction.notes ?? "",
    photos: transaction.photos ?? [],
    sourceId: transaction.sourceId,
    tagsText: transaction.tags.join(", "),
    title: transaction.title,
    type: transaction.type as CoreTransactionType,
  };
}

function splitTags(value: string) {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function isPositiveAmount(value: string) {
  return parseAmount(value) > 0;
}

function getTransactionCurrency(transaction: Transaction, sources: Source[]) {
  const source = sources.find((item) => item.id === transaction.sourceId);

  return source?.currency ?? transaction.currency;
}

function getCategoryName(
  categoryId: string | undefined,
  categories: Category[],
) {
  return categories.find((category) => category.id === categoryId)?.name;
}

function fileToPhoto(file: File) {
  return new Promise<TransactionPhoto>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      resolve({
        createdAt: nowIso(),
        dataUrl: String(reader.result),
        id: createId("photo"),
        mimeType: file.type,
        name: file.name,
        size: file.size,
      });
    });
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}

function transactionMatchesFilters(
  transaction: Transaction,
  filters: TransactionFilters,
  categories: Category[],
) {
  const query = filters.query.trim().toLowerCase();
  const categoryName =
    getCategoryName(transaction.categoryId, categories) ?? "";
  const searchable = [
    transaction.title,
    transaction.notes ?? "",
    categoryName,
    transaction.tags.join(" "),
  ]
    .join(" ")
    .toLowerCase();
  const transactionDate = transaction.date.slice(0, 10);

  return (
    (!query || searchable.includes(query)) &&
    (filters.type === "all" || transaction.type === filters.type) &&
    (filters.sourceId === "all" || transaction.sourceId === filters.sourceId) &&
    (filters.categoryId === "all" ||
      transaction.categoryId === filters.categoryId) &&
    (!filters.tag || transaction.tags.includes(filters.tag)) &&
    (!filters.fromDate || transactionDate >= filters.fromDate) &&
    (!filters.toDate || transactionDate <= filters.toDate)
  );
}

export default function TransactionsPage() {
  const {
    addTransaction,
    bulkDeleteTransactions,
    bulkUpdateTransactions,
    categories,
    categoryRules,
    deleteTransaction,
    fxRates,
    refreshFxRate,
    settings,
    sources,
    transactions,
    updateTransaction,
  } = useFinance();
  const activeSources = sources.filter((source) => !source.archived);
  const activeCategories = categories.filter((category) => !category.archived);
  const defaultSource = activeSources[0] ?? sources[0];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TransactionFormState>(() =>
    createEmptyForm(defaultSource),
  );
  const [filters, setFilters] = useState<TransactionFilters>({
    categoryId: "all",
    fromDate: "",
    query: "",
    sourceId: "all",
    tag: "",
    toDate: "",
    type: "all",
  });
  const [searchInput, setSearchInput] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState("");
  const [bulkSourceId, setBulkSourceId] = useState("");
  const [fxStatus, setFxStatus] = useState<string | null>(null);
  const autoFetchedFxPairs = useRef(new Set<string>());

  const effectiveSourceId = form.sourceId || defaultSource?.id || "";
  const source = sources.find((item) => item.id === effectiveSourceId);
  const destinationSource = sources.find(
    (item) => item.id === form.destinationSourceId,
  );
  const transferNeedsFx =
    form.type === "transfer" &&
    source !== undefined &&
    destinationSource !== undefined &&
    source.currency !== destinationSource.currency;
  const sourceCurrency = source?.currency;
  const destinationCurrency = destinationSource?.currency;
  const fxLookup = transferNeedsFx
    ? getFxRateLookup({
        baseCurrency: source.currency,
        quoteCurrency: destinationSource.currency,
        rates: fxRates,
      })
    : undefined;
  const fxConversion =
    transferNeedsFx && fxLookup
      ? convertAmount({
          amount: parseAmount(form.amount),
          baseCurrency: source.currency,
          quoteCurrency: destinationSource.currency,
          rates: fxRates,
        })
      : undefined;
  const roundedFxAmount =
    fxConversion && destinationSource
      ? roundCurrencyAmount(fxConversion.amount, destinationSource.currency)
      : undefined;
  const editingTransaction = transactions.find(
    (transaction) => transaction.id === editingId,
  );
  const filteredTransactions = useMemo(
    () =>
      [...transactions]
        .filter((transaction) =>
          transactionMatchesFilters(transaction, filters, categories),
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [categories, filters, transactions],
  );
  const allTags = useMemo(
    () =>
      Array.from(
        new Set(transactions.flatMap((transaction) => transaction.tags)),
      )
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [transactions],
  );
  // selectedIds survives filter changes, so bulk actions are driven by the
  // visible intersection instead: the badge, the buttons and the mutations all
  // read this one list, and a row the filters hide can never be touched.
  const selectedTransactions = filteredTransactions.filter((transaction) =>
    selectedIds.has(transaction.id),
  );
  const canSubmit =
    form.title.trim().length > 0 &&
    effectiveSourceId.length > 0 &&
    (form.type === "correction"
      ? parseAmount(form.amount) !== 0
      : isPositiveAmount(form.amount)) &&
    (form.type !== "transfer" ||
      (form.destinationSourceId.length > 0 &&
        form.destinationSourceId !== effectiveSourceId &&
        (!transferNeedsFx ||
          parseAmount(form.destinationAmount) > 0 ||
          fxLookup !== undefined)));

  // Debounce the search into the filter so the whole list isn't re-filtered and
  // re-sorted on every keystroke (multi-second lag at ~1,500 transactions).
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setFilters((current) =>
        current.query === searchInput
          ? current
          : { ...current, query: searchInput },
      );
    }, 200);

    return () => window.clearTimeout(timeoutId);
  }, [searchInput]);

  useEffect(() => {
    if (
      !transferNeedsFx ||
      !sourceCurrency ||
      !destinationCurrency ||
      fxLookup
    ) {
      return;
    }

    const pairKey = `${sourceCurrency}_${destinationCurrency}`;

    if (autoFetchedFxPairs.current.has(pairKey)) {
      return;
    }

    autoFetchedFxPairs.current.add(pairKey);
    let active = true;

    setFxStatus(`Fetching ${sourceCurrency} to ${destinationCurrency}...`);

    void refreshFxRate({
      baseCurrency: sourceCurrency,
      quoteCurrency: destinationCurrency,
    })
      .then((rate) => {
        if (!active) {
          return;
        }

        if (rate) {
          // Read the amount out of the latest form state instead of depending on
          // it: with form.amount as a dep, typing an amount re-ran the effect,
          // the ref guard early-returned, and the cleanup cancelled this fetch.
          setForm((current) => {
            const amount = parseAmount(current.amount);

            if (amount <= 0) {
              return current;
            }

            return {
              ...current,
              destinationAmount: String(
                roundCurrencyAmount(amount * rate.rate, destinationCurrency),
              ),
            };
          });
        }

        setFxStatus("Rate saved.");
      })
      .catch(() => {
        if (active) {
          setFxStatus("Rate unavailable; enter received amount manually.");
        }
      });

    return () => {
      active = false;
    };
  }, [
    destinationCurrency,
    fxLookup,
    refreshFxRate,
    sourceCurrency,
    transferNeedsFx,
  ]);

  function updateForm(partial: Partial<TransactionFormState>) {
    setForm((current) => ({
      ...current,
      ...partial,
    }));
  }

  function updateTitle(title: string) {
    setForm((current) => {
      if (current.categoryId || current.type === "transfer") {
        return {
          ...current,
          title,
        };
      }

      const rule = findCategoryRule(title, categoryRules);

      return {
        ...current,
        categoryId: rule?.categoryId ?? current.categoryId,
        title,
      };
    });
  }

  function changeType(type: CoreTransactionType) {
    setForm((current) => ({
      ...current,
      categoryId: type === "transfer" ? "" : current.categoryId,
      destinationAmount: type === "transfer" ? current.destinationAmount : "",
      destinationSourceId:
        type === "transfer" ? current.destinationSourceId : "",
      type,
    }));
  }

  function resetForm() {
    setEditingId(null);
    setForm(createEmptyForm(defaultSource));
    setFxStatus(null);
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) {
      return;
    }

    const photos = await Promise.all(Array.from(files).map(fileToPhoto));
    setForm((current) => ({
      ...current,
      photos: [...current.photos, ...photos],
    }));
  }

  function removePhoto(photoId: string) {
    setForm((current) => ({
      ...current,
      photos: current.photos.filter((photo) => photo.id !== photoId),
    }));
  }

  function formToInput(): TransactionInput {
    const amount = parseAmount(form.amount);
    const destinationAmount =
      form.type === "transfer"
        ? parseAmount(form.destinationAmount) || roundedFxAmount || amount
        : undefined;

    return {
      amount,
      categoryId:
        form.type === "transfer" ? undefined : form.categoryId || undefined,
      currency: source?.currency ?? settings.primaryCurrency,
      date: form.date,
      destinationAmount,
      destinationSourceId:
        form.type === "transfer" ? form.destinationSourceId : undefined,
      notes: form.notes.trim() || undefined,
      photos: form.photos,
      sourceId: effectiveSourceId,
      tags: splitTags(form.tagsText),
      title: form.title.trim(),
      type: form.type,
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    if (editingId) {
      await updateTransaction(editingId, formToInput(), {
        learnCategory: form.learnCategory,
      });
    } else {
      await addTransaction(formToInput(), {
        learnCategory: form.learnCategory,
      });
    }

    resetForm();
  }

  async function refreshTransferRate() {
    if (!transferNeedsFx || !source || !destinationSource) {
      return;
    }

    setFxStatus("Fetching rate...");

    try {
      const rate = await refreshFxRate({
        baseCurrency: source.currency,
        quoteCurrency: destinationSource.currency,
      });
      const amount = parseAmount(form.amount);

      if (rate && amount > 0) {
        updateForm({
          destinationAmount: String(
            roundCurrencyAmount(amount * rate.rate, destinationSource.currency),
          ),
        });
      }

      setFxStatus("Rate saved.");
    } catch {
      setFxStatus("Rate unavailable.");
    }
  }

  function useCachedTransferRate() {
    if (roundedFxAmount === undefined) {
      return;
    }

    updateForm({ destinationAmount: String(roundedFxAmount) });
    setFxStatus("Cached rate applied.");
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((current) => {
      if (
        filteredTransactions.length > 0 &&
        filteredTransactions.every((transaction) => current.has(transaction.id))
      ) {
        return new Set();
      }

      return new Set(filteredTransactions.map((transaction) => transaction.id));
    });
  }

  async function applyBulkEdit() {
    const ids = selectedTransactions.map((transaction) => transaction.id);

    if (!ids.length) {
      return;
    }

    await bulkUpdateTransactions(ids, {
      ...(bulkCategoryId ? { categoryId: bulkCategoryId } : {}),
      ...(bulkSourceId ? { sourceId: bulkSourceId } : {}),
    });
    setBulkCategoryId("");
    setBulkSourceId("");
    setSelectedIds(new Set());
  }

  async function deleteSelected() {
    const ids = selectedTransactions.map((transaction) => transaction.id);

    if (!ids.length) {
      return;
    }

    await bulkDeleteTransactions(ids);
    setSelectedIds(new Set());
  }

  return (
    <div className="grid gap-6 2xl:grid-cols-[440px_minmax(0,1fr)]">
      <section className="rounded-lg border bg-card p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ReceiptText aria-hidden="true" className="h-7 w-7 text-primary" />
            <div>
              <h1 className="text-2xl font-semibold">Transactions</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {editingTransaction
                  ? editingTransaction.title
                  : "Add transaction"}
              </p>
            </div>
          </div>
          {editingId ? (
            <Button
              onClick={resetForm}
              size="sm"
              type="button"
              variant="outline"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              New
            </Button>
          ) : (
            <Button asChild size="sm" variant="outline">
              <Link href="/transactions/scan">
                <ReceiptText aria-hidden="true" className="h-4 w-4" />
                Scan
              </Link>
            </Button>
          )}
        </div>

        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 2xl:grid-cols-2">
            {CORE_TYPES.map((item) => (
              <Button
                aria-pressed={form.type === item.value}
                key={item.value}
                onClick={() => changeType(item.value)}
                type="button"
                variant={form.type === item.value ? "default" : "outline"}
              >
                {item.label}
              </Button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="transaction-title">Title</Label>
              <Input
                id="transaction-title"
                onChange={(event) => updateTitle(event.target.value)}
                placeholder="Coffee"
                value={form.title}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="transaction-source">
                {form.type === "transfer" ? "From" : "Source"}
              </Label>
              <Select
                id="transaction-source"
                onChange={(event) =>
                  updateForm({ sourceId: event.target.value })
                }
                value={effectiveSourceId}
              >
                <option value="">Select source</option>
                {activeSources.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.currency})
                  </option>
                ))}
              </Select>
            </div>

            {form.type === "transfer" ? (
              <div className="space-y-2">
                <Label htmlFor="transaction-destination">To</Label>
                <Select
                  id="transaction-destination"
                  onChange={(event) =>
                    updateForm({ destinationSourceId: event.target.value })
                  }
                  value={form.destinationSourceId}
                >
                  <option value="">Select source</option>
                  {activeSources
                    .filter((item) => item.id !== effectiveSourceId)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.currency})
                      </option>
                    ))}
                </Select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="transaction-category">Category</Label>
                <Select
                  id="transaction-category"
                  onChange={(event) =>
                    updateForm({ categoryId: event.target.value })
                  }
                  value={form.categoryId}
                >
                  <option value="">No category</option>
                  {activeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="transaction-amount">
                Amount {source ? `(${source.currency})` : ""}
              </Label>
              <Input
                id="transaction-amount"
                inputMode="decimal"
                onChange={(event) => updateForm({ amount: event.target.value })}
                placeholder="0.00"
                value={form.amount}
              />
            </div>

            {form.type === "transfer" ? (
              <div className="space-y-2">
                <Label htmlFor="transaction-destination-amount">
                  Received{" "}
                  {destinationSource ? `(${destinationSource.currency})` : ""}
                </Label>
                <Input
                  id="transaction-destination-amount"
                  inputMode="decimal"
                  onChange={(event) =>
                    updateForm({ destinationAmount: event.target.value })
                  }
                  placeholder={form.amount || "0.00"}
                  value={form.destinationAmount}
                />
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="transaction-date">Date</Label>
                <Input
                  id="transaction-date"
                  onChange={(event) => updateForm({ date: event.target.value })}
                  type="date"
                  value={form.date}
                />
              </div>
            )}

            {transferNeedsFx ? (
              <div className="space-y-3 rounded-lg border p-3 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Label>FX rate</Label>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {fxLookup
                        ? `1 ${source.currency} = ${fxLookup.rate} ${destinationSource.currency}`
                        : `No saved ${source.currency} to ${destinationSource.currency} rate`}
                    </p>
                  </div>
                  {fxLookup ? <Badge>{fxLookup.status}</Badge> : null}
                </div>
                {roundedFxAmount !== undefined ? (
                  <p className="text-sm">
                    Estimated received:{" "}
                    <span className="font-medium">
                      {formatMoney(roundedFxAmount, destinationSource.currency)}
                    </span>
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={roundedFxAmount === undefined}
                    onClick={useCachedTransferRate}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Use rate
                  </Button>
                  <Button
                    onClick={refreshTransferRate}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <RefreshCcw aria-hidden="true" className="h-4 w-4" />
                    Refresh
                  </Button>
                  {fxStatus ? <Badge>{fxStatus}</Badge> : null}
                </div>
              </div>
            ) : null}

            {form.type === "transfer" ? (
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="transaction-date-transfer">Date</Label>
                <Input
                  id="transaction-date-transfer"
                  onChange={(event) => updateForm({ date: event.target.value })}
                  type="date"
                  value={form.date}
                />
              </div>
            ) : null}

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="transaction-tags">Tags</Label>
              <Input
                id="transaction-tags"
                onChange={(event) =>
                  updateForm({ tagsText: event.target.value })
                }
                placeholder="work, weekend"
                value={form.tagsText}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="transaction-notes">Notes</Label>
              <Textarea
                id="transaction-notes"
                onChange={(event) => updateForm({ notes: event.target.value })}
                value={form.notes}
              />
            </div>
          </div>

          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Label htmlFor="transaction-photos">Photos</Label>
              <div className="flex gap-2">
                <Button asChild size="sm" variant="outline">
                  <label htmlFor="transaction-photos">
                    <Camera aria-hidden="true" className="h-4 w-4" />
                    Add
                  </label>
                </Button>
                <input
                  accept="image/*"
                  className="sr-only"
                  id="transaction-photos"
                  multiple
                  onChange={(event) => addPhotos(event.target.files)}
                  type="file"
                />
              </div>
            </div>

            {form.photos.length > 0 ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {form.photos.map((photo) => (
                  <div
                    className="group relative overflow-hidden rounded-md border"
                    key={photo.id}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt=""
                      className="aspect-square w-full object-cover"
                      src={photo.dataUrl}
                    />
                    <button
                      aria-label={`Remove ${photo.name}`}
                      className="focus-ring absolute right-1 top-1 rounded-md bg-background/90 p-1 text-foreground opacity-90"
                      onClick={() => removePhoto(photo.id)}
                      type="button"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <ImagePlus aria-hidden="true" className="h-4 w-4" />
                <span>None attached</span>
              </div>
            )}
          </div>

          {form.type !== "transfer" && form.categoryId ? (
            <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
              <input
                checked={form.learnCategory}
                className="h-4 w-4"
                onChange={(event) =>
                  updateForm({ learnCategory: event.target.checked })
                }
                type="checkbox"
              />
              Learn category from title
            </label>
          ) : null}

          <Button className="w-full" disabled={!canSubmit} type="submit">
            <Save aria-hidden="true" className="h-4 w-4" />
            {editingId ? "Save transaction" : "Add transaction"}
          </Button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor="transaction-search">Search</Label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  className="pl-9"
                  id="transaction-search"
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Title, notes, tag"
                  value={searchInput}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
              <div className="space-y-2">
                <Label htmlFor="filter-type">Type</Label>
                <Select
                  id="filter-type"
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      type: event.target.value,
                    }))
                  }
                  value={filters.type}
                >
                  <option value="all">All</option>
                  {CORE_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="filter-source">Source</Label>
                <Select
                  id="filter-source"
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      sourceId: event.target.value,
                    }))
                  }
                  value={filters.sourceId}
                >
                  <option value="all">All</option>
                  {sources.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="filter-category">Category</Label>
                <Select
                  id="filter-category"
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      categoryId: event.target.value,
                    }))
                  }
                  value={filters.categoryId}
                >
                  <option value="all">All</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="filter-tag">Tag</Label>
                <Select
                  id="filter-tag"
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      tag: event.target.value,
                    }))
                  }
                  value={filters.tag}
                >
                  <option value="">All</option>
                  {allTags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="filter-from">From</Label>
                <Input
                  id="filter-from"
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      fromDate: event.target.value,
                    }))
                  }
                  type="date"
                  value={filters.fromDate}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="filter-to">To</Label>
                <Input
                  id="filter-to"
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      toDate: event.target.value,
                    }))
                  }
                  type="date"
                  value={filters.toDate}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={toggleAllVisible}
                size="sm"
                type="button"
                variant="outline"
              >
                <CheckSquare aria-hidden="true" className="h-4 w-4" />
                Select visible
              </Button>
              <Badge>{filteredTransactions.length} shown</Badge>
              <Badge>{selectedTransactions.length} selected</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Select
                aria-label="Bulk category"
                className="w-44"
                onChange={(event) => setBulkCategoryId(event.target.value)}
                value={bulkCategoryId}
              >
                <option value="">Bulk category</option>
                {activeCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Bulk source"
                className="w-44"
                onChange={(event) => setBulkSourceId(event.target.value)}
                value={bulkSourceId}
              >
                <option value="">Bulk source</option>
                {activeSources.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
              <Button
                disabled={
                  !selectedTransactions.length ||
                  (!bulkCategoryId && !bulkSourceId)
                }
                onClick={applyBulkEdit}
                size="sm"
                type="button"
              >
                Apply
              </Button>
              <Button
                disabled={!selectedTransactions.length}
                onClick={deleteSelected}
                size="sm"
                type="button"
                variant="destructive"
              >
                <Trash2 aria-hidden="true" className="h-4 w-4" />
                Delete
              </Button>
            </div>
          </div>
        </div>

        {filteredTransactions.length > 0 ? (
          <div className="grid gap-3">
            {filteredTransactions.map((transaction) => {
              const sourceForTransaction = sources.find(
                (item) => item.id === transaction.sourceId,
              );
              const destinationForTransaction = sources.find(
                (item) => item.id === transaction.destinationSourceId,
              );
              const category = categories.find(
                (item) => item.id === transaction.categoryId,
              );
              const currency = getTransactionCurrency(transaction, sources);
              const isSelected = selectedIds.has(transaction.id);

              return (
                <Card
                  className={cn(
                    isSelected && "border-primary ring-1 ring-primary",
                  )}
                  key={transaction.id}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start gap-3">
                      <label className="-m-2 flex cursor-pointer items-center p-2">
                        <input
                          aria-label={`Select ${transaction.title}`}
                          checked={isSelected}
                          className="h-5 w-5"
                          onChange={() => toggleSelected(transaction.id)}
                          type="checkbox"
                        />
                      </label>
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        {category ? (
                          <IconBadge
                            color={category.color}
                            icon={category.icon}
                          />
                        ) : (
                          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                            <AppIcon name="receipt" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <CardTitle className="truncate">
                              {transaction.title}
                            </CardTitle>
                            <Badge>
                              {
                                TYPE_LABELS[
                                  transaction.type as CoreTransactionType
                                ]
                              }
                            </Badge>
                          </div>
                          <CardDescription>
                            {formatDateOnly(transaction.date)} -{" "}
                            {sourceForTransaction?.name ?? "Missing source"}
                            {destinationForTransaction
                              ? ` -> ${destinationForTransaction.name}`
                              : ""}
                          </CardDescription>
                        </div>
                      </div>
                      <p
                        className={cn(
                          "shrink-0 text-right text-lg font-semibold",
                          transaction.type === "expense" && "text-destructive",
                          (transaction.type === "income" ||
                            transaction.type === "refund") &&
                            "text-primary",
                        )}
                      >
                        {formatMoney(transaction.amount, currency)}
                      </p>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {category ? <Badge>{category.name}</Badge> : null}
                      {transaction.tags.map((tag) => (
                        <Badge key={tag}>{tag}</Badge>
                      ))}
                      {transaction.photos.length ? (
                        <Badge>{transaction.photos.length} photo</Badge>
                      ) : null}
                    </div>

                    {transaction.notes ? (
                      <p className="text-sm leading-6 text-muted-foreground">
                        {transaction.notes}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => {
                          setEditingId(transaction.id);
                          setForm(transactionToForm(transaction));
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Edit3 aria-hidden="true" className="h-4 w-4" />
                        Edit
                      </Button>
                      <Button
                        onClick={() => deleteTransaction(transaction.id)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No transactions" />
        )}
      </section>
    </div>
  );
}
