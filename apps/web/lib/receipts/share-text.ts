import type { ReceiptScanResult } from "@/lib/receipts/schema";

export function parseCurrencyAmount(value: string) {
  const trimmed = value.trim();
  const negative =
    /\((.*)\)/.test(trimmed) ||
    /(^|[:\s])- ?(?:[$€£]|\d|rp\b|idr\b|usd\b|eur\b|gbp\b)/i.test(trimmed);
  const hasRupiah = /\b(idr|rp)\b/i.test(trimmed);
  const numeric = trimmed
    .replace(/[^\d.,-]/g, "")
    .replace(/^-/, "")
    .replace(/-/g, "");
  const lastComma = numeric.lastIndexOf(",");
  const lastDot = numeric.lastIndexOf(".");
  const separator = lastComma > lastDot ? "," : lastDot > -1 ? "." : "";
  let normalized = numeric;

  if (separator) {
    const parts = numeric.split(separator);
    const finalGroup = parts.at(-1) ?? "";
    const looksLikeThousands =
      hasRupiah ||
      (finalGroup.length === 3 && parts.length > 1) ||
      parts.length > 2;

    if (looksLikeThousands) {
      normalized = numeric.replace(/[.,]/g, "");
    } else {
      const integer = parts.slice(0, -1).join("").replace(/[.,]/g, "");
      normalized = `${integer}.${finalGroup}`;
    }
  }

  const parsed = Number(normalized);

  if (!Number.isFinite(parsed)) {
    return 0;
  }

  return negative ? -parsed : parsed;
}

function detectCurrency(text: string) {
  if (/\b(idr|rp)\b/i.test(text)) {
    return "IDR";
  }

  if (/\$/.test(text)) {
    return "USD";
  }

  if (/€/.test(text)) {
    return "EUR";
  }

  return "USD";
}

function amountAfterLabel(text: string, label: string) {
  const pattern = new RegExp(`${label}\\s*:?\\s*([^\\n]+)`, "i");
  const match = text.match(pattern);

  return match ? parseCurrencyAmount(match[1]) : undefined;
}

export function parseShareDetailsText(text: string): ReceiptScanResult {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const memberTotals: Array<{ personName: string; totalDue: number }> = [];

  for (const line of lines) {
    if (!/total\s+due/i.test(line)) {
      continue;
    }

    const amount = parseCurrencyAmount(line);
    const beforeLabel = line.split(/total\s+due/i)[0] ?? "";
    const afterLabel = line.split(/total\s+due/i)[1] ?? "";
    const personName =
      beforeLabel
        .trim()
        .replace(/[-:|•]+$/g, "")
        .trim() ||
      afterLabel
        .replace(/[:\-|•]/g, " ")
        .replace(/[A-Z]{2,3}\b/gi, "")
        .replace(/[$€£]?\s*[\d.,()-]+/g, "")
        .trim();

    if (personName) {
      memberTotals.push({
        personName,
        totalDue: amount,
      });
    }
  }

  const totalPaid = amountAfterLabel(text, "Total Paid");
  const subtotal = amountAfterLabel(text, "Subtotal");
  const discount = amountAfterLabel(text, "Discount");
  const merchantLine = lines.find(
    (line) =>
      !/total\s+due|total paid|subtotal|discount|summary|details/i.test(line),
  );

  return {
    currency: detectCurrency(text),
    globalDiscount: discount === undefined ? undefined : Math.abs(discount),
    items: [],
    memberTotals,
    merchant: merchantLine,
    rawTextExport: text,
    receipts: [],
    subtotal,
    totalPaid:
      totalPaid ??
      memberTotals.reduce((sum, member) => sum + member.totalDue, 0),
  };
}

export function formatShareDetailsText(scan: ReceiptScanResult) {
  // Each section is built without sentinel empties, then sections are joined
  // with a blank line. Optional header lines are conditionally spread in rather
  // than emitted as "" and filtered out, so real separators survive.
  const header = [
    scan.merchant ?? "Receipt",
    ...(scan.date ? [`Date: ${scan.date}`] : []),
    `Currency: ${scan.currency}`,
    ...(scan.subtotal === undefined ? [] : [`Subtotal: ${scan.subtotal}`]),
    ...(scan.globalDiscount === undefined
      ? []
      : [`Discount: -${scan.globalDiscount}`]),
    `Total Paid: ${scan.totalPaid}`,
  ];
  const memberTotals = [
    "Member totals",
    ...scan.memberTotals.map(
      (member) => `${member.personName} - Total due: ${member.totalDue}`,
    ),
  ];
  const details =
    scan.items.length > 0
      ? [
          "Details",
          ...scan.items.flatMap((item) => [
            `${item.name}: ${item.grossLineTotal - item.lineDiscount}`,
            ...item.assignments.map(
              (assignment) =>
                `  ${assignment.personName}: ${assignment.finalShare} (${assignment.mode})`,
            ),
          ]),
        ]
      : [];
  const sections =
    details.length > 0
      ? [header, memberTotals, details]
      : [header, memberTotals];

  return sections.map((section) => section.join("\n")).join("\n\n");
}
