import { parseMoneyValue } from "@/lib/currency";
import type {
  Category,
  Source,
  Transaction,
  TransactionInput,
  TransactionType,
} from "@/lib/finance/types";

const TRANSACTION_TYPES: TransactionType[] = [
  "expense",
  "income",
  "transfer",
  "refund",
  "correction",
  "upcoming",
  "recurring",
];

export const TRANSACTION_CSV_FIELDS = [
  { field: "date", label: "Date", required: true },
  { field: "type", label: "Type", required: false },
  { field: "title", label: "Title", required: true },
  { field: "amount", label: "Amount", required: true },
  { field: "currency", label: "Currency", required: false },
  { field: "source", label: "Source", required: false },
  {
    field: "destinationSource",
    label: "Destination source",
    required: false,
  },
  { field: "category", label: "Category", required: false },
  { field: "notes", label: "Notes", required: false },
  { field: "tags", label: "Tags", required: false },
] as const;

export type TransactionCsvField =
  (typeof TRANSACTION_CSV_FIELDS)[number]["field"];
export type TransactionCsvMapping = Partial<
  Record<TransactionCsvField, number | null>
>;

export type ParsedCsv = {
  headers: string[];
  rows: string[][];
};

export type BuildTransactionCsvResult = {
  errors: string[];
  inputs: TransactionInput[];
};

function escapeCsvCell(value: string | number | null | undefined) {
  const text = String(value ?? "");

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizeLookup(value: string) {
  return value.trim().toLowerCase();
}

function parseNumber(value: string) {
  // Locale-aware (decimal-comma, thousands, "(...)"-negatives). NaN when there
  // is no number, so the "amount is required" check below actually fires.
  return parseMoneyValue(value) ?? Number.NaN;
}

// Accepts a strict civil date "YYYY-MM-DD" (optionally with a trailing time),
// validated as a real calendar date. Returns the normalized date part or null.
// Anything else is rejected rather than stored verbatim and mis-bucketed.
function normalizeCsvDate(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());

  if (!match) {
    return null;
  }

  const [, year, month, day] = match;
  const asDate = new Date(Number(year), Number(month) - 1, Number(day));

  if (
    asDate.getFullYear() !== Number(year) ||
    asDate.getMonth() !== Number(month) - 1 ||
    asDate.getDate() !== Number(day)
  ) {
    return null;
  }

  return `${year}-${month}-${day}`;
}

function parseTransactionType(value: string): TransactionType {
  const normalized = value.trim().toLowerCase();

  return TRANSACTION_TYPES.includes(normalized as TransactionType)
    ? (normalized as TransactionType)
    : "expense";
}

function cell(row: string[], mapping: TransactionCsvMapping, field: TransactionCsvField) {
  const index = mapping[field];

  if (typeof index !== "number") {
    return "";
  }

  return row[index]?.trim() ?? "";
}

function recordLookup<T extends { id: string; name: string }>(records: T[]) {
  const lookup = new Map<string, T>();

  for (const record of records) {
    lookup.set(normalizeLookup(record.id), record);
    lookup.set(normalizeLookup(record.name), record);
  }

  return lookup;
}

export function serializeTransactionsCsv(input: {
  categories: Category[];
  sources: Source[];
  transactions: Transaction[];
}) {
  const sourceNames = new Map(
    input.sources.map((source) => [source.id, source.name]),
  );
  const categoryNames = new Map(
    input.categories.map((category) => [category.id, category.name]),
  );
  const rows = [
    TRANSACTION_CSV_FIELDS.map((field) => field.label),
    ...input.transactions.map((transaction) => [
      transaction.date,
      transaction.type,
      transaction.title,
      transaction.amount,
      transaction.currency,
      sourceNames.get(transaction.sourceId) ?? transaction.sourceId,
      transaction.destinationSourceId
        ? (sourceNames.get(transaction.destinationSourceId) ??
          transaction.destinationSourceId)
        : "",
      transaction.categoryId
        ? (categoryNames.get(transaction.categoryId) ?? transaction.categoryId)
        : "",
      transaction.notes ?? "",
      transaction.tags.join(", "),
    ]),
  ];

  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

export function parseCsv(text: string): ParsedCsv {
  const rows: string[][] = [];
  let row: string[] = [];
  let cellValue = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      cellValue += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(cellValue);
      cellValue = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") {
        index += 1;
      }

      row.push(cellValue);
      rows.push(row);
      row = [];
      cellValue = "";
      continue;
    }

    cellValue += char;
  }

  if (cellValue.length > 0 || row.length > 0) {
    row.push(cellValue);
    rows.push(row);
  }

  const [headers = [], ...bodyRows] = rows.filter((candidate) =>
    candidate.some((value) => value.trim().length > 0),
  );

  return {
    headers: headers.map((header) => header.trim()),
    rows: bodyRows,
  };
}

export function guessTransactionCsvMapping(headers: string[]) {
  const normalized = headers.map(normalizeHeader);
  const aliases: Record<TransactionCsvField, string[]> = {
    amount: ["amount", "value", "total", "paid"],
    category: ["category", "categoryname"],
    currency: ["currency", "ccy"],
    date: ["date", "transactiondate", "posteddate"],
    destinationSource: [
      "destination",
      "destinationsource",
      "to",
      "toaccount",
    ],
    notes: ["notes", "note"],
    source: ["source", "account", "accountname", "wallet"],
    tags: ["tags", "tag"],
    title: ["title", "description", "merchant", "name", "memo"],
    type: ["type", "transactiontype"],
  };
  const mapping: TransactionCsvMapping = {};

  for (const field of TRANSACTION_CSV_FIELDS) {
    const index = normalized.findIndex((header) =>
      aliases[field.field].includes(header),
    );

    mapping[field.field] = index >= 0 ? index : null;
  }

  return mapping;
}

export function buildTransactionsFromCsv(input: {
  categories: Category[];
  defaultCurrency: string;
  defaultSourceId?: string;
  mapping: TransactionCsvMapping;
  rows: string[][];
  sources: Source[];
}): BuildTransactionCsvResult {
  const errors: string[] = [];
  const inputs: TransactionInput[] = [];
  const sources = recordLookup(input.sources);
  const categories = recordLookup(input.categories);
  const fallbackSource =
    input.defaultSourceId ??
    (input.sources.length === 1 ? input.sources[0]?.id : undefined);

  input.rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const rawDate = cell(row, input.mapping, "date");
    const title = cell(row, input.mapping, "title");
    const amount = parseNumber(cell(row, input.mapping, "amount"));
    const sourceText = cell(row, input.mapping, "source");
    const categoryText = cell(row, input.mapping, "category");
    const destinationText = cell(row, input.mapping, "destinationSource");
    const source = sourceText ? sources.get(normalizeLookup(sourceText)) : null;
    const category = categoryText
      ? categories.get(normalizeLookup(categoryText))
      : null;
    const destination = destinationText
      ? sources.get(normalizeLookup(destinationText))
      : null;

    if (!rawDate) {
      errors.push(`Row ${rowNumber}: date is required.`);
      return;
    }

    const date = normalizeCsvDate(rawDate);

    if (!date) {
      errors.push(
        `Row ${rowNumber}: date "${rawDate}" must be a valid YYYY-MM-DD date.`,
      );
      return;
    }

    if (!title) {
      errors.push(`Row ${rowNumber}: title is required.`);
      return;
    }

    if (!Number.isFinite(amount)) {
      errors.push(`Row ${rowNumber}: amount is required.`);
      return;
    }

    if (sourceText && !source) {
      errors.push(`Row ${rowNumber}: source "${sourceText}" was not found.`);
      return;
    }

    if (!source && !fallbackSource) {
      errors.push(`Row ${rowNumber}: choose a fallback source.`);
      return;
    }

    if (categoryText && !category) {
      errors.push(
        `Row ${rowNumber}: category "${categoryText}" was not found.`,
      );
      return;
    }

    if (destinationText && !destination) {
      errors.push(
        `Row ${rowNumber}: destination "${destinationText}" was not found.`,
      );
      return;
    }

    const rawCurrency = cell(row, input.mapping, "currency").toUpperCase();
    const effectiveSource =
      source ??
      (fallbackSource
        ? sources.get(normalizeLookup(fallbackSource))
        : undefined);
    // Balances subtract the raw amount from the source while budgets and reports
    // filter on `currency`, so a row that disagrees with its source would leave
    // the balance without ever reaching the matching budget. Compared
    // case/space-insensitively: the cell is already uppercased, but a source
    // restored from a hand-edited backup may carry "usd", and a spurious
    // mismatch here aborts the whole import.
    if (
      effectiveSource &&
      /^[A-Z]{3}$/.test(rawCurrency) &&
      rawCurrency !== effectiveSource.currency.trim().toUpperCase()
    ) {
      errors.push(
        `Row ${rowNumber}: currency "${rawCurrency}" must match source "${effectiveSource.name}" (${effectiveSource.currency}).`,
      );
      return;
    }

    // Past the check the row IS the source's currency, so denominate it in the
    // source's stored spelling — that is what every downstream comparison
    // (balances, budget scope, report grouping) comes back to. An unmapped or
    // unusable currency cell follows the source too, rather than the app
    // default, so a CSV with no currency column imports into a non-primary
    // wallet unchanged.
    const currency =
      effectiveSource?.currency ??
      (/^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : input.defaultCurrency);

    // A cross-currency transfer needs a converted received amount, which the CSV
    // doesn't carry and this pure builder can't compute (no FX rates). Reject the
    // row instead of crediting the destination the raw source number.
    if (destination && destination.currency !== currency) {
      errors.push(
        `Row ${rowNumber}: cross-currency transfer to "${destinationText}" needs a converted received amount; import it manually.`,
      );
      return;
    }

    const tags = cell(row, input.mapping, "tags")
      .split(/[;,]/)
      .map((tag) => tag.trim())
      .filter(Boolean);

    inputs.push({
      amount,
      categoryId: category?.id,
      currency,
      date,
      destinationAmount: destination ? amount : undefined,
      destinationSourceId: destination?.id,
      notes: cell(row, input.mapping, "notes"),
      photos: [],
      sourceId: source?.id ?? fallbackSource ?? "",
      tags,
      title,
      type: parseTransactionType(cell(row, input.mapping, "type")),
    });
  });

  return {
    errors,
    inputs: inputs.filter((transaction) => transaction.sourceId),
  };
}
