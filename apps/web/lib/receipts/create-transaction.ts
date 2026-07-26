import type {
  CoverExpenseInput,
  CoverParticipantInput,
  TransactionInput,
  TransactionPhoto,
} from "@/lib/finance/types";
import { normalizeCurrency } from "@/lib/fx/rates";
import type { ReceiptScanResult } from "@/lib/receipts/schema";
import { formatShareDetailsText } from "@/lib/receipts/share-text";

const DEFAULT_REMINDER_DAYS = 7;

function receiptNotes(scan: ReceiptScanResult) {
  return scan.rawTextExport?.trim()
    ? scan.rawTextExport
    : formatShareDetailsText(scan);
}

export function createTransactionFromReceipt(input: {
  categoryId?: string;
  date: string;
  photos?: TransactionPhoto[];
  receiptScanId?: string;
  scan: ReceiptScanResult;
  sourceCurrency?: string;
  sourceId: string;
  tags?: string[];
}): TransactionInput {
  // A transaction is denominated in its source's currency — the manual entry
  // form forces `source.currency` for the same reason. A receipt booked in a
  // different currency is subtracted raw by computeSourceBalance while reports
  // convert it, so the one row counts two ways. Callers that know the source's
  // currency pass it and get a hard failure instead.
  const currency = input.sourceCurrency
    ? normalizeCurrency(input.sourceCurrency)
    : input.scan.currency;

  if (
    input.sourceCurrency &&
    normalizeCurrency(input.scan.currency) !== currency
  ) {
    throw new Error(
      `Receipt is in ${input.scan.currency}, but the selected source holds ${currency}.`,
    );
  }

  return {
    amount: input.scan.totalPaid,
    categoryId: input.categoryId,
    currency,
    date: input.date,
    notes: receiptNotes(input.scan),
    photos: input.photos ?? [],
    receiptScanId: input.receiptScanId,
    sourceId: input.sourceId,
    tags: input.tags ?? ["receipt"],
    title: input.scan.merchant ?? "Receipt",
    type: "expense",
  };
}

// Builds a Cover from a scanned bill split. The receipt math already allocates
// exact per-member amounts (tax/service/fees/discounts included), so each
// participant is created in "amount" mode with that exact share — no need to
// re-run any split logic. The chosen `meName` member is marked isMe (the payer,
// excluded from "owed back to me"); everyone else owes their share.
export function createCoverFromReceipt(input: {
  date: string;
  meName?: string;
  people?: Array<{ id: string; name: string }>;
  reminderDays?: number;
  scan: ReceiptScanResult;
  transactionId: string;
}): CoverExpenseInput {
  const meName = input.meName?.trim().toLowerCase();
  const personIdByName = new Map(
    (input.people ?? []).map((person) => [
      person.name.trim().toLowerCase(),
      person.id,
    ]),
  );

  const participants: CoverParticipantInput[] = input.scan.memberTotals.map(
    (member) => {
      const normalized = member.personName.trim().toLowerCase();

      return {
        isMe: meName ? normalized === meName : false,
        personId: personIdByName.get(normalized),
        personName: member.personName,
        shareAmount: member.totalDue,
        splitMode: "amount",
        splitValue: member.totalDue,
      };
    },
  );

  return {
    currency: input.scan.currency,
    date: input.date,
    participants,
    reminderDays: input.reminderDays ?? DEFAULT_REMINDER_DAYS,
    title: input.scan.merchant ?? "Receipt",
    totalAmount: input.scan.totalPaid,
    transactionId: input.transactionId,
  };
}
