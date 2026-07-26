"use client";

import Link from "next/link";
import {
  Camera,
  ClipboardPaste,
  Copy,
  FileJson,
  KeyRound,
  Loader2,
  Plus,
  ReceiptText,
  Save,
  ScanText,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { ComponentProps, FormEvent, useMemo, useRef, useState } from "react";

import { useFinance } from "@/components/finance-provider";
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
import { formatMoney, parseCurrencyAmount } from "@/lib/currency";
import type { TransactionPhoto } from "@/lib/finance/types";
import { normalizeCurrency } from "@/lib/fx/rates";
import { createId, nowIso } from "@/lib/id";
import {
  RECEIPT_PARSER_VERSION,
  normalizeModelReceiptOutput,
} from "@/lib/receipts/parser";
import {
  DEFAULT_GEMINI_API_KEY,
  DEFAULT_RECEIPT_OCR_MODEL,
  extractReceiptWithGemini,
  validateReceiptOcrModel,
} from "@/lib/receipts/ocr-config";
import {
  computeItemsSubtotal,
  computeReceiptSplit,
  relabelReceiptCurrency,
} from "@/lib/receipts/split-math";
import type {
  ReceiptImage,
  ReceiptItem,
  ReceiptScanResult,
  ReceiptSplitAssignment,
  ReceiptSplitMode,
} from "@/lib/receipts/schema";
import {
  formatShareDetailsText,
  parseShareDetailsText,
} from "@/lib/receipts/share-text";

const MAX_RECEIPT_IMAGES = 5;

const SPLIT_MODE_OPTIONS: Array<{ label: string; value: ReceiptSplitMode }> = [
  { label: "Equal", value: "equal" },
  { label: "Shares", value: "share" },
  { label: "Fixed", value: "fixed" },
];

type SelectedReceiptImage = Omit<ReceiptImage, "scanId">;

function todayInputValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());

  return date.toISOString().slice(0, 10);
}

function parseNumber(value: string) {
  return parseCurrencyAmount(value);
}

function parseOptionalNumber(value: string) {
  return value.trim() === "" ? undefined : parseNumber(value);
}

type MoneyInputProps = Omit<
  ComponentProps<typeof Input>,
  "onChange" | "value"
> & {
  onCommit: (value: number | undefined) => void;
  // Optional fields commit `undefined` for an empty box (the split then derives
  // them); required ones commit 0.
  optional?: boolean;
  value: number | undefined;
};

// Money fields hold their raw keystrokes while they are being edited. Rendering
// String(parsed) back on every change swallows a typed decimal point —
// parseCurrencyAmount("12.") is 12 — so typing "12.50" would land as 1250.
function MoneyInput({ onCommit, optional, value, ...props }: MoneyInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <Input
      {...props}
      inputMode="decimal"
      onBlur={() => setDraft(null)}
      onChange={(event) => {
        const next = event.target.value;

        setDraft(next);
        onCommit(optional ? parseOptionalNumber(next) : parseNumber(next));
      }}
      value={draft ?? (value === undefined ? "" : String(value))}
    />
  );
}

function splitMemberNames(value: string) {
  return value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

function getScanMemberNames(scan: ReceiptScanResult) {
  const names = new Set<string>();

  for (const member of scan.memberTotals) {
    if (member.personName.trim()) {
      names.add(member.personName.trim());
    }
  }

  for (const item of scan.items) {
    for (const assignment of item.assignments) {
      if (assignment.personName.trim()) {
        names.add(assignment.personName.trim());
      }
    }
  }

  return Array.from(names);
}

function fileToReceiptImage(file: File) {
  return new Promise<SelectedReceiptImage>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      resolve({
        createdAt: nowIso(),
        dataUrl: String(reader.result),
        id: createId("img"),
        mimeType: file.type || "image/jpeg",
        name: file.name,
        size: file.size,
      });
    });
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}

function imagesToTransactionPhotos(
  images: SelectedReceiptImage[],
): TransactionPhoto[] {
  return images.map((image) => ({
    createdAt: image.createdAt,
    dataUrl: image.dataUrl,
    id: image.id,
    mimeType: image.mimeType,
    name: image.name,
    size: image.size,
  }));
}

function recomputeScanWithItems(scan: ReceiptScanResult, items: ReceiptItem[]) {
  return {
    ...computeReceiptSplit({
      currency: scan.currency,
      date: scan.date,
      fees: scan.fees,
      globalDiscount: scan.globalDiscount,
      items,
      merchant: scan.merchant,
      receipts: scan.receipts,
      serviceCharge: scan.serviceCharge,
      subtotal: scan.subtotal,
      tax: scan.tax,
      time: scan.time,
    }),
    rawTextExport: scan.rawTextExport,
  };
}

function createAssignment(personName = "Me"): ReceiptSplitAssignment {
  return {
    finalShare: 0,
    mode: "equal",
    personName,
    value: 1,
  };
}

function addNameToDraft(current: string, name: string) {
  const names = splitMemberNames(current);

  if (names.some((item) => item.toLowerCase() === name.toLowerCase())) {
    return current;
  }

  return [...names, name].join(", ");
}

export default function ReceiptScanPage() {
  const {
    addReceiptExpense,
    categories,
    isLoading,
    people,
    settings,
    sources,
    updateSettings,
  } = useFinance();
  const activeSources = sources.filter((source) => !source.archived);
  const activeCategories = categories.filter((category) => !category.archived);
  const activePeople = people.filter((person) => !person.archived);
  const [textImport, setTextImport] = useState("");
  const [jsonImport, setJsonImport] = useState("");
  const [images, setImages] = useState<SelectedReceiptImage[]>([]);
  const [memberDraft, setMemberDraft] = useState("Me");
  const [scan, setScan] = useState<ReceiptScanResult | null>(null);
  const [rawModelResponse, setRawModelResponse] = useState<unknown>(undefined);
  const [sourceId, setSourceId] = useState(activeSources[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState(todayInputValue());
  const [createCover, setCreateCover] = useState(false);
  const [meName, setMeName] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState(
    settings.receiptOcrApiKey || DEFAULT_GEMINI_API_KEY,
  );
  const [showKeyPrompt, setShowKeyPrompt] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isValidatingModel, setIsValidatingModel] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const ocrAbortRef = useRef<AbortController | null>(null);

  const configuredApiKey =
    settings.receiptOcrApiKey.trim() || DEFAULT_GEMINI_API_KEY.trim();
  const keyPromptOpen = showKeyPrompt || (!isLoading && !configuredApiKey);
  const effectiveSourceId = sourceId || activeSources[0]?.id || "";
  const selectedSource = sources.find(
    (source) => source.id === effectiveSourceId,
  );
  const receiptCurrency = scan ? normalizeCurrency(scan.currency) : "";
  const sourceCurrency = selectedSource
    ? normalizeCurrency(selectedSource.currency)
    : "";
  // The saved transaction is booked in scan.currency against this source, so a
  // mismatch would leave a row the balance subtracts raw and reports convert.
  const currencyMismatch = Boolean(
    scan && selectedSource && receiptCurrency !== sourceCurrency,
  );
  const canSave = Boolean(
    scan && effectiveSourceId && categoryId && date && !currencyMismatch,
  );
  const warnings = scan?.warnings ?? [];
  const memberTotal = useMemo(
    () =>
      scan?.memberTotals.reduce(
        (total, member) => total + member.totalDue,
        0,
      ) ?? 0,
    [scan],
  );
  const memberNames = useMemo(
    () => splitMemberNames(memberDraft),
    [memberDraft],
  );
  const itemsSubtotal = useMemo(
    () => (scan ? computeItemsSubtotal(scan.items, scan.currency) : 0),
    [scan],
  );
  const owedToMe = useMemo(() => {
    if (!scan) {
      return 0;
    }

    const me = meName.trim().toLowerCase();

    return scan.memberTotals
      .filter((member) => member.personName.trim().toLowerCase() !== me)
      .reduce((total, member) => total + member.totalDue, 0);
  }, [meName, scan]);

  function applyScan(nextScan: ReceiptScanResult, rawResponse?: unknown) {
    const names = getScanMemberNames(nextScan);

    setScan(nextScan);
    setMemberDraft(names.length > 0 ? names.join(", ") : "Me");
    setRawModelResponse(rawResponse);
    setMeName(
      nextScan.memberTotals.find(
        (member) => member.personName.trim().toLowerCase() === "me",
      )?.personName ?? "",
    );
    setCreateCover(nextScan.memberTotals.length > 1);
  }

  function importShareText() {
    if (!textImport.trim()) {
      return;
    }

    applyScan(parseShareDetailsText(textImport));
    setStatus("Imported share text.");
  }

  function importJson() {
    if (!jsonImport.trim()) {
      return;
    }

    try {
      const parsed = JSON.parse(jsonImport) as unknown;

      applyScan(normalizeModelReceiptOutput(parsed), parsed);
      setStatus("Imported model JSON.");
    } catch {
      setStatus("JSON could not be parsed.");
    }
  }

  async function addImages(files: FileList | null) {
    if (!files?.length) {
      return;
    }

    const availableSlots = MAX_RECEIPT_IMAGES - images.length;
    const selectedFiles = Array.from(files).slice(0, availableSlots);

    if (selectedFiles.length < files.length) {
      setStatus("Only five receipt images can be attached.");
    }

    const nextImages = await Promise.all(selectedFiles.map(fileToReceiptImage));

    setImages((current) => [...current, ...nextImages]);
  }

  function removeImage(imageId: string) {
    setImages((current) => current.filter((image) => image.id !== imageId));
  }

  async function saveApiKey() {
    const nextKey = apiKeyDraft.trim();

    if (!nextKey) {
      return;
    }

    await updateSettings({ receiptOcrApiKey: nextKey });
    setShowKeyPrompt(false);
    setStatus("Gemini key saved.");
  }

  async function validateModel() {
    if (!configuredApiKey) {
      setShowKeyPrompt(true);
      return;
    }

    setIsValidatingModel(true);
    setStatus("Checking model.");

    try {
      const modelExists = await validateReceiptOcrModel({
        apiKey: configuredApiKey,
        model: settings.receiptOcrModel || DEFAULT_RECEIPT_OCR_MODEL,
      });

      setStatus(modelExists ? "Model is available." : "Model was not found.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Model check failed.");
    } finally {
      setIsValidatingModel(false);
    }
  }

  async function runOcr() {
    if (!configuredApiKey) {
      setShowKeyPrompt(true);
      return;
    }

    if (!images.length) {
      setStatus("Attach a receipt image first.");
      return;
    }

    const controller = new AbortController();
    let timedOut = false;
    // A stalled mobile request would otherwise hang with isExtracting stuck true
    // and no way out but a reload (which loses the in-state images).
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 60000);

    ocrAbortRef.current = controller;
    setIsExtracting(true);
    setStatus("Parsing receipt.");

    try {
      const result = await extractReceiptWithGemini({
        apiKey: configuredApiKey,
        images,
        model: settings.receiptOcrModel || DEFAULT_RECEIPT_OCR_MODEL,
        signal: controller.signal,
      });

      applyScan(result.scan, result.rawModelResponse);
      setStatus("Receipt parsed.");
    } catch (error) {
      if (timedOut) {
        setStatus("Receipt parsing timed out. Try again.");
      } else if (controller.signal.aborted) {
        setStatus("Canceled receipt parsing.");
      } else {
        setStatus(
          error instanceof Error ? error.message : "Receipt parsing failed.",
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      ocrAbortRef.current = null;
      setIsExtracting(false);
    }
  }

  function cancelOcr() {
    ocrAbortRef.current?.abort();
  }

  async function copyShareText() {
    if (!scan) {
      return;
    }

    try {
      await navigator.clipboard.writeText(formatShareDetailsText(scan));
      setStatus("Share text copied.");
    } catch {
      setStatus("Clipboard is unavailable.");
    }
  }

  function updateScanTotals(
    patch: Partial<
      Pick<
        ReceiptScanResult,
        "fees" | "globalDiscount" | "serviceCharge" | "subtotal" | "tax"
      >
    >,
  ) {
    if (!scan) {
      return;
    }

    const nextScan = {
      ...scan,
      ...patch,
    };

    setScan(recomputeScanWithItems(nextScan, nextScan.items));
  }

  // Relabels a misread receipt currency to the selected source's. Amounts are
  // kept verbatim — nothing here converts money, so this is only correct when
  // the printed amounts really are in the source's currency — but they are
  // re-expressed at the new currency's decimals. This cannot just re-run the
  // split: a share-text import (parseShareDetailsText always returns items: [])
  // has member totals and no items, and re-splitting that erases every member
  // total. relabelReceiptCurrency branches on that and is shared with /tools/ocr.
  function applySourceCurrency() {
    if (!scan || !selectedSource) {
      return;
    }

    setScan(relabelReceiptCurrency(scan, sourceCurrency));
    setStatus(`Receipt amounts are now read as ${sourceCurrency}.`);
  }

  function updateReceiptSummary(
    receiptIndex: number,
    patch: Partial<ReceiptScanResult["receipts"][number]>,
  ) {
    if (!scan) {
      return;
    }

    setScan({
      ...scan,
      receipts: scan.receipts.map((receipt, index) =>
        index === receiptIndex ? { ...receipt, ...patch } : receipt,
      ),
    });
  }

  function updateItem(itemId: string, patch: Partial<ReceiptItem>) {
    if (!scan) {
      return;
    }

    const nextItems = scan.items.map((item) =>
      item.id === itemId ? { ...item, ...patch } : item,
    );

    setScan(recomputeScanWithItems(scan, nextItems));
  }

  function updateAssignment(
    itemId: string,
    assignmentIndex: number,
    patch: Partial<ReceiptSplitAssignment>,
  ) {
    if (!scan) {
      return;
    }

    const nextItems = scan.items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            assignments: item.assignments.map((assignment, index) =>
              index === assignmentIndex
                ? { ...assignment, ...patch }
                : assignment,
            ),
          }
        : item,
    );

    setScan(recomputeScanWithItems(scan, nextItems));
  }

  function addAssignment(itemId: string) {
    if (!scan) {
      return;
    }

    const nextPerson = memberNames[0] ?? "Me";
    const nextItems = scan.items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            assignments: [...item.assignments, createAssignment(nextPerson)],
          }
        : item,
    );

    setScan(recomputeScanWithItems(scan, nextItems));
  }

  function removeAssignment(itemId: string, assignmentIndex: number) {
    if (!scan) {
      return;
    }

    const nextItems = scan.items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            assignments: item.assignments.filter(
              (_assignment, index) => index !== assignmentIndex,
            ),
          }
        : item,
    );

    setScan(recomputeScanWithItems(scan, nextItems));
  }

  function splitItemEqually(itemId: string) {
    if (!scan) {
      return;
    }

    const names = memberNames.length > 0 ? memberNames : ["Me"];
    const nextItems = scan.items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            assignments: names.map(createAssignment),
          }
        : item,
    );

    setScan(recomputeScanWithItems(scan, nextItems));
  }

  function addSavedPersonToMembers(name: string) {
    setMemberDraft((current) => addNameToDraft(current, name));
  }

  function addCustomItem() {
    if (!scan) {
      return;
    }

    const nextItem: ReceiptItem = {
      assignments: [createAssignment(memberNames[0] ?? "Me")],
      grossLineTotal: 0,
      id: createId("item"),
      lineDiscount: 0,
      name: "Custom item",
      quantity: 1,
    };

    setScan(recomputeScanWithItems(scan, [...scan.items, nextItem]));
  }

  function deleteItem(itemId: string) {
    if (!scan) {
      return;
    }

    setScan(
      recomputeScanWithItems(
        scan,
        scan.items.filter((item) => item.id !== itemId),
      ),
    );
  }

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!scan || !canSave || isSaving) {
      return;
    }

    setIsSaving(true);

    try {
      const { cover } = await addReceiptExpense({
        categoryId,
        createCover,
        date,
        images,
        meName: meName || undefined,
        parserVersion: RECEIPT_PARSER_VERSION,
        photos: imagesToTransactionPhotos(images),
        rawModelResponse,
        scan,
        sourceId: effectiveSourceId,
      });

      // Reset the imported receipt so a second submit can't create a duplicate
      // transaction+scan+cover bundle.
      setScan(null);
      setImages([]);
      setTextImport("");
      setJsonImport("");
      setRawModelResponse(undefined);
      setCreateCover(false);
      setMeName("");
      setStatus(cover ? "Expense and Cover created." : "Transaction created.");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Could not save the expense.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {keyPromptOpen ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Gemini key required</CardTitle>
              <CardDescription>
                Receipt OCR needs a local Gemini API key.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="scan-gemini-key">Gemini key</Label>
                <Input
                  autoComplete="off"
                  id="scan-gemini-key"
                  onChange={(event) => setApiKeyDraft(event.target.value)}
                  type="password"
                  value={apiKeyDraft}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!apiKeyDraft.trim()}
                  onClick={saveApiKey}
                  type="button"
                >
                  <KeyRound aria-hidden="true" className="h-4 w-4" />
                  Save key
                </Button>
                <Button asChild type="button" variant="outline">
                  <Link href="/settings">Settings</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <ScanText aria-hidden="true" className="h-7 w-7 text-primary" />
          <div>
            <h1 className="text-3xl font-semibold">Receipt scan</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              OCR, text import, and split review.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={isValidatingModel || !configuredApiKey}
            onClick={validateModel}
            type="button"
            variant="outline"
          >
            {isValidatingModel ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <KeyRound aria-hidden="true" className="h-4 w-4" />
            )}
            Check model
          </Button>
          <Button asChild variant="outline">
            <Link href="/tools/ocr">
              <ReceiptText aria-hidden="true" className="h-4 w-4" />
              OCR tool
            </Link>
          </Button>
          <Button
            disabled={!scan}
            onClick={copyShareText}
            type="button"
            variant="outline"
          >
            <Copy aria-hidden="true" className="h-4 w-4" />
            Copy share text
          </Button>
        </div>
      </div>

      {status ? <Badge>{status}</Badge> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Receipt images</CardTitle>
              <CardDescription>
                Attach up to five receipt photos for native OCR.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <label htmlFor="receipt-images">
                    <Camera aria-hidden="true" className="h-4 w-4" />
                    Add images
                  </label>
                </Button>
                <input
                  accept="image/*"
                  className="sr-only"
                  id="receipt-images"
                  multiple
                  onChange={(event) => addImages(event.target.files)}
                  type="file"
                />
                <Button
                  disabled={isExtracting || images.length === 0}
                  onClick={runOcr}
                  type="button"
                >
                  {isExtracting ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                  ) : (
                    <Wand2 aria-hidden="true" className="h-4 w-4" />
                  )}
                  Parse receipt
                </Button>
                {isExtracting ? (
                  <Button
                    onClick={cancelOcr}
                    type="button"
                    variant="outline"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                    Cancel
                  </Button>
                ) : null}
              </div>

              {images.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {images.map((image) => (
                    <div
                      className="group relative overflow-hidden rounded-md border"
                      key={image.id}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        alt=""
                        className="aspect-square w-full object-cover"
                        src={image.dataUrl}
                      />
                      <button
                        aria-label={`Remove ${image.name}`}
                        className="focus-ring absolute right-1 top-1 rounded-md bg-background/90 p-1 text-foreground opacity-90"
                        onClick={() => removeImage(image.id)}
                        type="button"
                      >
                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No receipt images attached.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Share text import</CardTitle>
              <CardDescription>
                Paste the detailed bill text with member total due lines.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                className="min-h-56"
                onChange={(event) => setTextImport(event.target.value)}
                placeholder={
                  "Warung Sari\nTotal Paid: Rp 110.000\nAlice - Total due: Rp 55.000\nMe - Total due: Rp 55.000"
                }
                value={textImport}
              />
              <Button
                disabled={!textImport.trim()}
                onClick={importShareText}
                type="button"
              >
                <ClipboardPaste aria-hidden="true" className="h-4 w-4" />
                Import text
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Manual JSON import</CardTitle>
              <CardDescription>
                Paste model output for normalization and split math.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                className="min-h-40 font-mono text-xs"
                onChange={(event) => setJsonImport(event.target.value)}
                placeholder='{"currency":"USD","merchant":"Cafe","items":[]}'
                value={jsonImport}
              />
              <Button
                disabled={!jsonImport.trim()}
                onClick={importJson}
                type="button"
                variant="outline"
              >
                <FileJson aria-hidden="true" className="h-4 w-4" />
                Import JSON
              </Button>
            </CardContent>
          </Card>

          {scan ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle>Items</CardTitle>
                    <CardDescription>
                      Edit item totals and split assignments.
                    </CardDescription>
                  </div>
                  <Button onClick={addCustomItem} size="sm" type="button">
                    <Plus aria-hidden="true" className="h-4 w-4" />
                    Add item
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="scan-members">Members</Label>
                  <Input
                    id="scan-members"
                    onChange={(event) => setMemberDraft(event.target.value)}
                    placeholder="Me, Alice, Ben"
                    value={memberDraft}
                  />
                  {activePeople.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {activePeople.map((person) => (
                        <Button
                          key={person.id}
                          onClick={() => addSavedPersonToMembers(person.name)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {person.name}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                  <datalist id="scan-member-options">
                    {["Me", ...activePeople.map((person) => person.name)].map(
                      (name) => (
                        <option key={name} value={name} />
                      ),
                    )}
                  </datalist>
                </div>

                {scan.items.length > 0 ? (
                  <div className="space-y-4">
                    {scan.items.map((item) => (
                      <div
                        className="space-y-3 rounded-md border p-3"
                        key={item.id}
                      >
                        <div className="grid gap-3 md:grid-cols-[1fr_120px_120px_120px_auto]">
                          <div className="space-y-2">
                            <Label htmlFor={`${item.id}-name`}>Item</Label>
                            <Input
                              id={`${item.id}-name`}
                              onChange={(event) =>
                                updateItem(item.id, {
                                  name: event.target.value,
                                })
                              }
                              value={item.name}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`${item.id}-tag`}>Receipt</Label>
                            <Input
                              id={`${item.id}-tag`}
                              onChange={(event) =>
                                updateItem(item.id, {
                                  receiptTag: event.target.value || undefined,
                                })
                              }
                              value={item.receiptTag ?? ""}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`${item.id}-gross`}>Gross</Label>
                            <MoneyInput
                              id={`${item.id}-gross`}
                              onCommit={(value) =>
                                updateItem(item.id, {
                                  grossLineTotal: value ?? 0,
                                })
                              }
                              value={item.grossLineTotal}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`${item.id}-discount`}>
                              Discount
                            </Label>
                            <MoneyInput
                              id={`${item.id}-discount`}
                              onCommit={(value) =>
                                updateItem(item.id, {
                                  lineDiscount: value ?? 0,
                                })
                              }
                              value={item.lineDiscount}
                            />
                          </div>
                          <div className="flex items-end gap-2">
                            <Button
                              onClick={() => splitItemEqually(item.id)}
                              type="button"
                              variant="outline"
                            >
                              Equal
                            </Button>
                            <Button
                              aria-label={`Delete ${item.name}`}
                              onClick={() => deleteItem(item.id)}
                              size="icon"
                              type="button"
                              variant="ghost"
                            >
                              <Trash2 aria-hidden="true" className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          {item.assignments.map((assignment, index) => (
                            // Keyed by position only: the person name is edited
                            // in this row, so keying on it would remount the
                            // input and drop focus on every keystroke.
                            <div
                              className="grid gap-2 md:grid-cols-[1fr_130px_120px_auto]"
                              key={`${item.id}-${index}`}
                            >
                              <Input
                                aria-label="Person"
                                list="scan-member-options"
                                onChange={(event) =>
                                  updateAssignment(item.id, index, {
                                    personName: event.target.value,
                                  })
                                }
                                value={assignment.personName}
                              />
                              <Select
                                aria-label="Split mode"
                                onChange={(event) =>
                                  updateAssignment(item.id, index, {
                                    mode: event.target
                                      .value as ReceiptSplitMode,
                                  })
                                }
                                value={assignment.mode}
                              >
                                {SPLIT_MODE_OPTIONS.map((option) => (
                                  <option
                                    key={option.value}
                                    value={option.value}
                                  >
                                    {option.label}
                                  </option>
                                ))}
                              </Select>
                              <MoneyInput
                                aria-label="Split value"
                                onCommit={(value) =>
                                  updateAssignment(item.id, index, {
                                    value: value ?? 0,
                                  })
                                }
                                value={assignment.value}
                              />
                              <Button
                                aria-label={`Remove ${assignment.personName}`}
                                onClick={() => removeAssignment(item.id, index)}
                                size="icon"
                                type="button"
                                variant="ghost"
                              >
                                <X aria-hidden="true" className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                          <Button
                            onClick={() => addAssignment(item.id)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <Plus aria-hidden="true" className="h-4 w-4" />
                            Add split
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No line items in this import.
                  </p>
                )}
              </CardContent>
            </Card>
          ) : null}
        </section>

        <form className="space-y-4" onSubmit={onSave}>
          <Card>
            <CardHeader>
              <CardTitle>Create transaction</CardTitle>
              <CardDescription>
                Confirm source, category, and date before saving.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
                <div className="space-y-2">
                  <Label htmlFor="scan-source">Source</Label>
                  <Select
                    id="scan-source"
                    onChange={(event) => setSourceId(event.target.value)}
                    value={effectiveSourceId}
                  >
                    <option value="">Select source</option>
                    {activeSources.map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.name} ({source.currency})
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="scan-category">Category</Label>
                  <Select
                    id="scan-category"
                    onChange={(event) => setCategoryId(event.target.value)}
                    value={categoryId}
                  >
                    <option value="">Select category</option>
                    {activeCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="scan-date">Date</Label>
                  <Input
                    id="scan-date"
                    onChange={(event) => setDate(event.target.value)}
                    type="date"
                    value={date}
                  />
                </div>
              </div>

              {currencyMismatch ? (
                <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                  <p>
                    This receipt was read as {receiptCurrency}, but{" "}
                    {selectedSource?.name} holds {sourceCurrency}. Pick a{" "}
                    {receiptCurrency} source, or confirm the amounts are{" "}
                    {sourceCurrency} — they are booked as printed, never
                    converted.
                  </p>
                  <Button
                    onClick={applySourceCurrency}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Amounts are {sourceCurrency}
                  </Button>
                </div>
              ) : null}

              <Button disabled={!canSave || isSaving} type="submit">
                <Save aria-hidden="true" className="h-4 w-4" />
                {isSaving ? "Saving..." : "Create expense"}
              </Button>
            </CardContent>
          </Card>

          {scan && scan.memberTotals.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Split the bill</CardTitle>
                <CardDescription>
                  Track who owes you with a Cover linked to this expense.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    checked={createCover}
                    className="h-4 w-4 rounded border-input accent-primary"
                    onChange={(event) => setCreateCover(event.target.checked)}
                    type="checkbox"
                  />
                  Create a Cover from this split
                </label>

                {createCover ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="scan-me">You are</Label>
                      <Select
                        id="scan-me"
                        onChange={(event) => setMeName(event.target.value)}
                        value={meName}
                      >
                        <option value="">I only paid (everyone owes me)</option>
                        {scan.memberTotals.map((member) => (
                          <option
                            key={member.personName}
                            value={member.personName}
                          >
                            {member.personName}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="flex items-center justify-between rounded-md border p-3 text-sm">
                      <span className="text-muted-foreground">
                        Owed back to you
                      </span>
                      <span className="font-semibold">
                        {formatMoney(owedToMe, scan.currency)}
                      </span>
                    </div>
                    {people.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Tip: add people in Contacts to link debts to a saved
                        person.
                      </p>
                    ) : null}
                  </>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Review</CardTitle>
              <CardDescription>
                Parsed receipt and member totals.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {scan ? (
                <>
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">Merchant</p>
                    <p className="font-medium">{scan.merchant ?? "Receipt"}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Paid</p>
                      <p className="text-lg font-semibold">
                        {formatMoney(scan.totalPaid, scan.currency)}
                      </p>
                    </div>
                    <div className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Members</p>
                      <p className="text-lg font-semibold">
                        {formatMoney(memberTotal, scan.currency)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-md border p-3">
                    <p className="text-sm font-medium">Totals</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="scan-subtotal">Subtotal</Label>
                        <MoneyInput
                          id="scan-subtotal"
                          onCommit={(value) =>
                            updateScanTotals({ subtotal: value })
                          }
                          optional
                          placeholder={String(itemsSubtotal)}
                          value={scan.subtotal}
                        />
                        <p className="text-xs text-muted-foreground">
                          Left blank it follows the item lines (
                          {formatMoney(itemsSubtotal, scan.currency)}).
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="scan-tax">Tax</Label>
                        <MoneyInput
                          id="scan-tax"
                          onCommit={(value) => updateScanTotals({ tax: value })}
                          optional
                          value={scan.tax}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="scan-service">Service</Label>
                        <MoneyInput
                          id="scan-service"
                          onCommit={(value) =>
                            updateScanTotals({ serviceCharge: value })
                          }
                          optional
                          value={scan.serviceCharge}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="scan-fees">Fees</Label>
                        <MoneyInput
                          id="scan-fees"
                          onCommit={(value) =>
                            updateScanTotals({ fees: value })
                          }
                          optional
                          value={scan.fees}
                        />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="scan-discount">Global discount</Label>
                        <MoneyInput
                          id="scan-discount"
                          onCommit={(value) =>
                            updateScanTotals({ globalDiscount: value })
                          }
                          optional
                          value={scan.globalDiscount}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {scan.memberTotals.map((member) => (
                      <div
                        className="flex items-center justify-between gap-3 rounded-md border p-3"
                        key={member.personName}
                      >
                        <span className="text-sm font-medium">
                          {member.personName}
                        </span>
                        <span className="text-sm">
                          {formatMoney(member.totalDue, scan.currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {scan.receipts.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-sm font-medium">Receipt summaries</p>
                      {scan.receipts.map((receipt, index) => (
                        // Same reason as the split rows: the tag is edited
                        // here, so it cannot be part of the key.
                        <div
                          className="grid gap-2 rounded-md border p-3 text-sm"
                          key={`receipt-${index}`}
                        >
                          <div className="grid gap-2 sm:grid-cols-[90px_1fr]">
                            <div className="space-y-1">
                              <Label htmlFor={`receipt-${index}-tag`}>
                                Tag
                              </Label>
                              <Input
                                id={`receipt-${index}-tag`}
                                onChange={(event) =>
                                  updateReceiptSummary(index, {
                                    tag: event.target.value,
                                  })
                                }
                                value={receipt.tag}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor={`receipt-${index}-merchant`}>
                                Merchant
                              </Label>
                              <Input
                                id={`receipt-${index}-merchant`}
                                onChange={(event) =>
                                  updateReceiptSummary(index, {
                                    merchant: event.target.value,
                                  })
                                }
                                value={receipt.merchant}
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`receipt-${index}-total`}>
                              Receipt total
                            </Label>
                            <MoneyInput
                              id={`receipt-${index}-total`}
                              onCommit={(value) =>
                                updateReceiptSummary(index, {
                                  grandTotal: value ?? 0,
                                })
                              }
                              value={receipt.grandTotal}
                            />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {formatMoney(receipt.grandTotal, scan.currency)}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {warnings.length > 0 ? (
                    <div className="space-y-2">
                      {warnings.map((warning) => (
                        <Badge
                          key={`${warning.code}-${warning.itemId ?? warning.message}`}
                        >
                          {warning.message}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Import receipt data to review it here.
                </p>
              )}

              {selectedSource ? (
                <p className="text-xs text-muted-foreground">
                  {createCover && scan && scan.memberTotals.length > 0
                    ? `Saved as a full expense in ${selectedSource.name}, plus a Cover for the split.`
                    : `Saved as a full expense in ${selectedSource.name}.`}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </form>
      </div>
    </div>
  );
}
