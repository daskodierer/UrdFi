import { currencyDecimals } from "@/lib/currency";
import type {
  ReceiptItem,
  ReceiptScanResult,
  ReceiptSplitAssignment,
  ReceiptSplitInput,
  ReceiptWarning,
} from "@/lib/receipts/schema";

const DEFAULT_DECIMALS = 2;

function roundMoney(value: number, decimals = DEFAULT_DECIMALS) {
  const factor = 10 ** decimals;

  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function positive(value: number | undefined) {
  return Number.isFinite(value) ? Math.max(Number(value), 0) : 0;
}

function allocateProportionally(
  total: number,
  weights: Array<{ key: string; weight: number }>,
  decimals = DEFAULT_DECIMALS,
) {
  const totalWeight = weights.reduce((sum, item) => sum + positive(item.weight), 0);

  if (!totalWeight) {
    return new Map<string, number>();
  }

  const factor = 10 ** decimals;
  const exact = weights.map((item) => {
    const raw = (total * positive(item.weight)) / totalWeight;
    const floored = Math.floor(raw * factor) / factor;

    return {
      ...item,
      floored,
      remainder: raw - floored,
    };
  });
  let remainingCents = Math.round(
    (roundMoney(total, decimals) -
      exact.reduce((sum, item) => sum + item.floored, 0)) *
      factor,
  );
  const sorted = [...exact].sort((a, b) => b.remainder - a.remainder);
  const result = new Map<string, number>();

  for (const item of exact) {
    result.set(item.key, item.floored);
  }

  for (const item of sorted) {
    if (remainingCents <= 0) {
      break;
    }

    result.set(item.key, roundMoney((result.get(item.key) ?? 0) + 1 / factor));
    remainingCents -= 1;
  }

  return result;
}

function splitItem(
  item: ReceiptItem,
  warnings: ReceiptWarning[],
  decimals: number,
) {
  const lineTotal = roundMoney(
    Math.max(item.grossLineTotal - positive(item.lineDiscount), 0),
    decimals,
  );
  const fixedAssignments = item.assignments.filter(
    (assignment) => assignment.mode === "fixed",
  );
  const weightedAssignments = item.assignments.filter(
    (assignment) => assignment.mode !== "fixed",
  );
  const fixedTotal = fixedAssignments.reduce(
    (sum, assignment) => sum + positive(assignment.value),
    0,
  );

  if (!item.assignments.length) {
    warnings.push({
      code: "unassigned-item",
      itemId: item.id,
      message: `${item.name} has no split assignments.`,
    });

    return {
      item: {
        ...item,
        assignments: [],
      },
      lineTotal,
    };
  }

  if (fixedTotal > lineTotal) {
    warnings.push({
      code: "fixed-split-exceeds-item",
      itemId: item.id,
      message: `${item.name} has fixed shares above the item total.`,
    });
  }

  const remaining = roundMoney(Math.max(lineTotal - fixedTotal, 0), decimals);
  const weightTotal = weightedAssignments.reduce((sum, assignment) => {
    if (assignment.mode === "equal") {
      return sum + 1;
    }

    return sum + positive(assignment.value);
  }, 0);

  if (remaining > 0 && weightedAssignments.length > 0 && weightTotal === 0) {
    warnings.push({
      code: "zero-split-weight",
      itemId: item.id,
      message: `${item.name} has weighted assignments with no positive weight.`,
    });
  }

  const weightedAllocations = allocateProportionally(
    remaining,
    weightedAssignments.map((assignment, index) => ({
      key: `${assignment.personName}-${index}`,
      weight: assignment.mode === "equal" ? 1 : assignment.value,
    })),
    decimals,
  );

  let weightedIndex = 0;
  const assignments: ReceiptSplitAssignment[] = item.assignments.map(
    (assignment) => {
      if (assignment.mode === "fixed") {
        return {
          ...assignment,
          finalShare: roundMoney(positive(assignment.value), decimals),
        };
      }

      const allocation = weightedAllocations.get(
        `${assignment.personName}-${weightedIndex}`,
      );
      weightedIndex += 1;

      return {
        ...assignment,
        finalShare: roundMoney(allocation ?? 0, decimals),
      };
    },
  );

  return {
    item: {
      ...item,
      assignments,
    },
    lineTotal,
  };
}

export function computeReceiptSplit(input: ReceiptSplitInput): ReceiptScanResult {
  const warnings: ReceiptWarning[] = [];
  const decimals = currencyDecimals(input.currency);
  const splitItems = input.items.map((item) =>
    splitItem(item, warnings, decimals),
  );
  const itemsSubtotal = roundMoney(
    splitItems.reduce((sum, item) => sum + item.lineTotal, 0),
    decimals,
  );
  const subtotal = roundMoney(input.subtotal ?? itemsSubtotal, decimals);
  const memberBaseTotals = new Map<string, number>();

  for (const { item } of splitItems) {
    for (const assignment of item.assignments) {
      memberBaseTotals.set(
        assignment.personName,
        roundMoney(
          (memberBaseTotals.get(assignment.personName) ?? 0) +
            assignment.finalShare,
          decimals,
        ),
      );
    }
  }

  const memberWeights = Array.from(memberBaseTotals.entries()).map(
    ([personName, totalDue]) => ({
      key: personName,
      weight: totalDue,
    }),
  );
  const discount = positive(input.globalDiscount);
  const fees =
    positive(input.tax) + positive(input.serviceCharge) + positive(input.fees);
  const discountAllocations = allocateProportionally(
    discount,
    memberWeights,
    decimals,
  );
  const feeAllocations = allocateProportionally(fees, memberWeights, decimals);
  const memberTotals = Array.from(memberBaseTotals.entries())
    .map(([personName, baseTotal]) => ({
      personName,
      totalDue: roundMoney(
        baseTotal -
          (discountAllocations.get(personName) ?? 0) +
          (feeAllocations.get(personName) ?? 0),
        decimals,
      ),
    }))
    .sort((a, b) => a.personName.localeCompare(b.personName));
  const totalPaid = roundMoney(subtotal - discount + fees, decimals);
  const memberTotalSum = roundMoney(
    memberTotals.reduce((sum, member) => sum + member.totalDue, 0),
    decimals,
  );

  if (memberTotals.length > 0 && memberTotalSum !== totalPaid) {
    const delta = roundMoney(totalPaid - memberTotalSum, decimals);
    // Distinguish penny-level rounding residue (safe to absorb onto one member)
    // from a real subtotal/item mismatch (missed or mis-scanned items, or a
    // manual subtotal override). The residue is bounded by a few minor units;
    // anything larger would silently overcharge member[0], so surface it.
    const unit = 1 / 10 ** decimals;
    const roundingTolerance = (memberTotals.length + 1) * unit;

    if (Math.abs(delta) > roundingTolerance) {
      warnings.push({
        code: "totals-mismatch",
        message: `Member totals (${memberTotalSum}) don't match the paid total (${totalPaid}); check the subtotal and item lines.`,
      });
    } else {
      memberTotals[0] = {
        ...memberTotals[0],
        totalDue: roundMoney(memberTotals[0].totalDue + delta, decimals),
      };
      warnings.push({
        code: "rounding-adjustment",
        message: "Adjusted one member total to match the rounded paid total.",
      });
    }
  }

  return {
    currency: input.currency,
    date: input.date,
    fees: input.fees,
    globalDiscount: input.globalDiscount,
    items: splitItems.map(({ item }) => item),
    memberTotals,
    merchant: input.merchant,
    receipts: input.receipts ?? [],
    serviceCharge: input.serviceCharge,
    subtotal,
    tax: input.tax,
    time: input.time,
    totalPaid,
    warnings,
  };
}

