"use client";

import Link from "next/link";
import { ClipboardPaste, ReceiptText, ScanText, Save } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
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
import { formatMoney } from "@/lib/currency";
import { normalizeCurrency } from "@/lib/fx/rates";
import { RECEIPT_PARSER_VERSION } from "@/lib/receipts/parser";
import { relabelReceiptCurrency } from "@/lib/receipts/split-math";
import { parseShareDetailsText } from "@/lib/receipts/share-text";
import type { ReceiptScanResult } from "@/lib/receipts/schema";

const OCR_IFRAME_SRC = "/ocr/index.html";
const RECEIPT_MESSAGE = "urdfi:receipt-scan-result";
const SHARE_TEXT_MESSAGE = "urdfi:share-details-text";
const BRIDGE_READY_MESSAGE = "urdfi:ocr-bridge-ready";
const BRIDGE_READY_TIMEOUT_MS = 6000;

function todayInputValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());

  return date.toISOString().slice(0, 10);
}

function isValidMemberTotal(value: unknown): boolean {
  if (!value || typeof value !== "object") {
    return false;
  }

  const member = value as Record<string, unknown>;

  return (
    typeof member.personName === "string" &&
    typeof member.totalDue === "number"
  );
}

// Validates an untrusted postMessage payload into a ReceiptScanResult. The
// create helpers only read currency/totalPaid/merchant/memberTotals, but we
// require the full array shape so a malformed message is rejected at the door.
function coerceScanResult(payload: unknown): ReceiptScanResult | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate = payload as Record<string, unknown>;

  if (
    typeof candidate.currency !== "string" ||
    typeof candidate.totalPaid !== "number" ||
    !Array.isArray(candidate.items) ||
    !Array.isArray(candidate.receipts) ||
    !Array.isArray(candidate.memberTotals)
  ) {
    return null;
  }

  // Element-shape check: createCoverFromReceipt calls .trim() on personName and
  // books totalDue as money, so a malformed member ({} or {personName: 123})
  // would crash the (otherwise uncaught) save. Reject the whole payload instead.
  if (!candidate.memberTotals.every(isValidMemberTotal)) {
    return null;
  }

  return payload as ReceiptScanResult;
}

function detectMeName(scan: ReceiptScanResult) {
  const me = scan.memberTotals.find((member) => /^me$/i.test(member.personName));

  return me?.personName ?? scan.memberTotals[0]?.personName ?? "";
}

export default function OcrToolPage() {
  const { addReceiptExpense, categories, sources } = useFinance();
  const activeSources = sources.filter((source) => !source.archived);
  const activeCategories = categories.filter((category) => !category.archived);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeAvailable, setIframeAvailable] = useState(false);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [bridgeBlocked, setBridgeBlocked] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [result, setResult] = useState<ReceiptScanResult | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState(todayInputValue);
  const [meName, setMeName] = useState("");
  const [createCover, setCreateCover] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const memberNames = useMemo(
    () =>
      result
        ? Array.from(
            new Set(result.memberTotals.map((member) => member.personName)),
          )
        : [],
    [result],
  );

  // A transaction is denominated in its source's currency and amounts are never
  // converted at write time, so a receipt read as USD must not be booked
  // against an IDR wallet. addReceiptExpense throws on the mismatch; catch it
  // here first so the user gets the fix (pick another source, or relabel the
  // amounts) instead of a failed save. detectCurrency in share-text defaults to
  // USD when the pasted text carries no marker, so this fires easily.
  const selectedSource = activeSources.find((source) => source.id === sourceId);
  const receiptCurrency = result ? normalizeCurrency(result.currency) : "";
  const sourceCurrency = selectedSource
    ? normalizeCurrency(selectedSource.currency)
    : "";
  const currencyMismatch = Boolean(
    result && selectedSource && receiptCurrency !== sourceCurrency,
  );

  // Relabels a misread receipt currency to the selected source's. Amounts are
  // kept verbatim — nothing here converts money — but they are re-expressed at
  // the new currency's decimals, so this is only correct when the printed
  // amounts really are in the source's currency.
  function applySourceCurrency() {
    if (!result || !selectedSource) {
      return;
    }

    setResult(relabelReceiptCurrency(result, sourceCurrency));
    setStatus(`Receipt amounts are now read as ${sourceCurrency}.`);
  }

  // Detect whether a fallback OCR HTML app is actually bundled before showing a
  // broken iframe. The native scanner remains the primary path either way.
  useEffect(() => {
    let active = true;

    fetch(OCR_IFRAME_SRC, { method: "HEAD" })
      .then((response) => {
        if (active) {
          setIframeAvailable(response.ok);
        }
      })
      .catch(() => {
        if (active) {
          setIframeAvailable(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // A frame refused by frame-ancestors / X-Frame-Options still fires load and
  // the HEAD probe above still returns 200, so a missing handshake is the only
  // signal that the panel is blank because framing was blocked.
  useEffect(() => {
    if (!iframeAvailable || bridgeReady) {
      return;
    }

    const timer = window.setTimeout(
      () => setBridgeBlocked(true),
      BRIDGE_READY_TIMEOUT_MS,
    );

    return () => window.clearTimeout(timer);
  }, [bridgeReady, iframeAvailable]);

  function acceptResult(scan: ReceiptScanResult, message: string) {
    setResult(scan);
    setSourceId((current) => current || activeSources[0]?.id || "");
    setMeName(detectMeName(scan));
    setCreateCover(scan.memberTotals.length > 0);
    setStatus(message);
  }

  // Receive results from the iframe per the plan's postMessage contract. The
  // frame is sandboxed without allow-same-origin, so it can neither script this
  // window nor touch IndexedDB, and it posts from an opaque ("null") origin.
  // Identify it by window reference instead: only accept messages whose source
  // is our own iframe, then require a versioned, shape-valid payload.
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const frame = iframeRef.current;

      if (!frame || event.source !== frame.contentWindow) {
        return;
      }

      const data = event.data as Record<string, unknown> | null;

      if (!data || typeof data !== "object" || data.version !== 1) {
        return;
      }

      if (data.type === BRIDGE_READY_MESSAGE) {
        setBridgeReady(true);
        setBridgeBlocked(false);

        return;
      }

      if (data.type === RECEIPT_MESSAGE) {
        const scan = coerceScanResult(data.payload);

        if (scan) {
          acceptResult(scan, "Imported a receipt from the OCR tool.");
        } else {
          setStatus("Received an invalid receipt payload.");
        }

        return;
      }

      if (data.type === SHARE_TEXT_MESSAGE && typeof data.text === "string") {
        acceptResult(
          parseShareDetailsText(data.text),
          "Imported share text from the OCR tool.",
        );
      }
    }

    window.addEventListener("message", onMessage);

    return () => window.removeEventListener("message", onMessage);
    // acceptResult closes over setState setters only; safe to bind once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSources]);

  function importPastedText() {
    const parsed = parseShareDetailsText(pasteText);

    if (parsed.memberTotals.length === 0 && parsed.totalPaid === 0) {
      setStatus("Couldn't find any totals in that text.");
      return;
    }

    acceptResult(parsed, "Parsed share text.");
  }

  async function createFromResult() {
    if (
      !result ||
      !sourceId ||
      !categoryId ||
      !date ||
      isSaving ||
      currencyMismatch
    ) {
      return;
    }

    setIsSaving(true);

    try {
      const { cover } = await addReceiptExpense({
        categoryId,
        createCover,
        date,
        images: [],
        meName: meName || undefined,
        parserVersion: RECEIPT_PARSER_VERSION,
        rawModelResponse: undefined,
        scan: result,
        sourceId,
      });

      setResult(null);
      setPasteText("");
      setStatus(cover ? "Created expense and cover." : "Created expense.");
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Could not create the transaction.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ScanText aria-hidden="true" className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-3xl font-semibold">Receipt scan (fallback)</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Import from an external OCR tool, or paste shared bill text. The{" "}
            <Link className="text-primary underline" href="/transactions/scan">
              native scanner
            </Link>{" "}
            is the primary path.
          </p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>OCR tool</CardTitle>
            <CardDescription>
              An external HTML OCR app can send results here via postMessage.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {iframeAvailable ? (
              <div className="space-y-3">
                <iframe
                  allow="clipboard-read; clipboard-write"
                  className="h-[560px] w-full rounded-md border"
                  ref={iframeRef}
                  sandbox="allow-scripts allow-forms"
                  src={OCR_IFRAME_SRC}
                  title="Fallback receipt OCR"
                />
                {bridgeBlocked ? (
                  <p className="text-sm text-destructive">
                    The OCR tool never answered. If the panel above is blank,
                    this deploy is refusing same-origin framing — the{" "}
                    <code className="rounded bg-muted px-1">/ocr/*</code> rule
                    in{" "}
                    <code className="rounded bg-muted px-1">
                      public/_headers
                    </code>{" "}
                    has to allow{" "}
                    <code className="rounded bg-muted px-1">
                      frame-ancestors &apos;self&apos;
                    </code>
                    . Paste the bill text on the right in the meantime.
                  </p>
                ) : null}
              </div>
            ) : (
              <EmptyState
                action={
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Drop an OCR web app at{" "}
                    <code className="rounded bg-muted px-1">
                      public/ocr/index.html
                    </code>{" "}
                    that posts a{" "}
                    <code className="rounded bg-muted px-1">
                      {RECEIPT_MESSAGE}
                    </code>{" "}
                    message, or paste shared bill text on the right.
                  </p>
                }
                className="min-h-44"
                title="No OCR tool bundled"
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Paste share text</CardTitle>
            <CardDescription>
              Paste the detailed/summary bill text copied from another device.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              className="min-h-44 font-mono text-xs"
              onChange={(event) => setPasteText(event.target.value)}
              placeholder={"Dinner\nAlex - Total due: $12.50\nSam - Total due: $9.00\nTotal Paid: $21.50"}
              value={pasteText}
            />
            <Button
              disabled={pasteText.trim().length === 0}
              onClick={importPastedText}
              type="button"
              variant="outline"
            >
              <ClipboardPaste aria-hidden="true" className="h-4 w-4" />
              Parse text
            </Button>
          </CardContent>
        </Card>
      </div>

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle>{result.merchant ?? "Receipt"}</CardTitle>
            <CardDescription>
              {formatMoney(result.totalPaid, result.currency)} total ·{" "}
              {result.memberTotals.length} members
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {activeSources.length === 0 ? (
              <p className="text-sm text-destructive">
                Add a source first to record this expense.{" "}
                <Link className="underline" href="/sources">
                  Manage sources
                </Link>
                .
              </p>
            ) : null}

            {result.memberTotals.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {result.memberTotals.map((member) => (
                  <li
                    className="flex items-center justify-between gap-3"
                    key={member.personName}
                  >
                    <span>{member.personName}</span>
                    <span className="font-medium">
                      {formatMoney(member.totalDue, result.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ocr-source">Paid from</Label>
                <Select
                  id="ocr-source"
                  onChange={(event) => setSourceId(event.target.value)}
                  value={sourceId}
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
                <Label htmlFor="ocr-category">Category</Label>
                <Select
                  id="ocr-category"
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
                <Label htmlFor="ocr-date">Date</Label>
                <Input
                  id="ocr-date"
                  onChange={(event) => setDate(event.target.value)}
                  type="date"
                  value={date}
                />
              </div>

              {createCover && memberNames.length > 0 ? (
                <div className="space-y-2">
                  <Label htmlFor="ocr-me">I am (payer)</Label>
                  <Select
                    id="ocr-me"
                    onChange={(event) => setMeName(event.target.value)}
                    value={meName}
                  >
                    <option value="">Not in the split</option>
                    {memberNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
            </div>

            {result.memberTotals.length > 0 ? (
              <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
                <input
                  checked={createCover}
                  className="h-4 w-4"
                  onChange={(event) => setCreateCover(event.target.checked)}
                  type="checkbox"
                />
                Also create a Cover so members owe their share back
              </label>
            ) : null}

            {currencyMismatch ? (
              <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <p>
                  This text was read as {receiptCurrency}, but{" "}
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

            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={
                  !sourceId ||
                  !categoryId ||
                  !date ||
                  isSaving ||
                  currencyMismatch
                }
                onClick={createFromResult}
                type="button"
              >
                <Save aria-hidden="true" className="h-4 w-4" />
                {isSaving ? "Creating..." : "Create transaction"}
              </Button>
              <Button
                onClick={() => setResult(null)}
                type="button"
                variant="ghost"
              >
                Discard
              </Button>
              <Button asChild type="button" variant="outline">
                <Link href="/transactions">
                  <ReceiptText aria-hidden="true" className="h-4 w-4" />
                  Transactions
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {status ? <Badge>{status}</Badge> : null}
    </div>
  );
}
