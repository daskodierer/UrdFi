import { describe, expect, test } from "bun:test";

import {
  createCoverFromReceipt,
  createTransactionFromReceipt,
} from "./create-transaction";
import type { ReceiptScanResult } from "./schema";

function scanResult(): ReceiptScanResult {
  return {
    currency: "USD",
    items: [],
    memberTotals: [
      { personName: "Me", totalDue: 30 },
      { personName: "Alice", totalDue: 40 },
      { personName: "Ben", totalDue: 30 },
    ],
    merchant: "Dinner",
    receipts: [],
    totalPaid: 100,
  };
}

describe("createCoverFromReceipt", () => {
  test("maps member totals to amount-mode participants, marks me, links people", () => {
    const cover = createCoverFromReceipt({
      date: "2026-06-10",
      meName: "Me",
      people: [{ id: "p-alice", name: "alice" }],
      scan: scanResult(),
      transactionId: "txn-1",
    });

    expect(cover.transactionId).toBe("txn-1");
    expect(cover.totalAmount).toBe(100);
    expect(cover.currency).toBe("USD");
    expect(cover.title).toBe("Dinner");
    expect(cover.reminderDays).toBe(7);
    expect(cover.participants).toEqual([
      {
        isMe: true,
        personId: undefined,
        personName: "Me",
        shareAmount: 30,
        splitMode: "amount",
        splitValue: 30,
      },
      {
        isMe: false,
        personId: "p-alice",
        personName: "Alice",
        shareAmount: 40,
        splitMode: "amount",
        splitValue: 40,
      },
      {
        isMe: false,
        personId: undefined,
        personName: "Ben",
        shareAmount: 30,
        splitMode: "amount",
        splitValue: 30,
      },
    ]);
  });

  test("no me selected means no participant is flagged isMe", () => {
    const cover = createCoverFromReceipt({
      date: "2026-06-10",
      scan: scanResult(),
      transactionId: "txn-2",
    });

    expect(cover.participants.every((participant) => !participant.isMe)).toBe(
      true,
    );
  });
});

describe("createTransactionFromReceipt", () => {
  test("preserves pasted share text verbatim in notes", () => {
    const rawTextExport = "Original pasted text\nAlice total due: $12.34";
    const transaction = createTransactionFromReceipt({
      date: "2026-06-10",
      receiptScanId: "scan-1",
      scan: {
        ...scanResult(),
        rawTextExport,
      },
      sourceId: "src-1",
    });

    expect(transaction.notes).toBe(rawTextExport);
    expect(transaction.receiptScanId).toBe("scan-1");
  });

  test("books the expense in the source's currency", () => {
    const transaction = createTransactionFromReceipt({
      date: "2026-06-10",
      scan: scanResult(),
      sourceCurrency: "usd",
      sourceId: "src-1",
    });

    expect(transaction.currency).toBe("USD");
  });

  test("refuses a receipt whose currency is not the source's", () => {
    let thrown = "";

    try {
      createTransactionFromReceipt({
        date: "2026-06-10",
        scan: { ...scanResult(), currency: "IDR", totalPaid: 250_000 },
        sourceCurrency: "USD",
        sourceId: "src-1",
      });
    } catch (error) {
      thrown = error instanceof Error ? error.message : "";
    }

    expect(thrown).toBe(
      "Receipt is in IDR, but the selected source holds USD.",
    );
  });
});
