import { currencyDecimals } from "@/lib/currency";
import { parseLocalDate } from "@/lib/finance/dates";
import type { CoverSplitMode } from "@/lib/finance/types";

const DEFAULT_DECIMALS = 2;

export type CoverSplitDraft = {
  isMe?: boolean;
  personId?: string;
  personName: string;
  value: number;
};

export type ComputedCoverParticipant = {
  isMe: boolean;
  personId?: string;
  personName: string;
  shareAmount: number;
  splitMode: CoverSplitMode;
  splitValue: number;
};

export type CoverSplitResult = {
  imbalance: number;
  participants: ComputedCoverParticipant[];
  totalAssigned: number;
};

function roundMoney(value: number, decimals = DEFAULT_DECIMALS) {
  const factor = 10 ** decimals;

  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function positive(value: number | undefined) {
  return Number.isFinite(value) ? Math.max(Number(value), 0) : 0;
}

function allocateProportionally(
  total: number,
  weights: Array<{ index: number; weight: number }>,
  decimals = DEFAULT_DECIMALS,
) {
  const totalWeight = weights.reduce((sum, item) => sum + positive(item.weight), 0);

  if (!totalWeight) {
    return new Map<number, number>();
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
  const result = new Map<number, number>();

  for (const item of exact) {
    result.set(item.index, item.floored);
  }

  for (const item of sorted) {
    if (remainingCents <= 0) {
      break;
    }

    result.set(item.index, roundMoney((result.get(item.index) ?? 0) + 1 / factor));
    remainingCents -= 1;
  }

  return result;
}

export function computeCoverSplit(input: {
  currency: string;
  mode: CoverSplitMode;
  participants: CoverSplitDraft[];
  totalAmount: number;
}): CoverSplitResult {
  const decimals = currencyDecimals(input.currency);
  const totalAmount = roundMoney(positive(input.totalAmount), decimals);
  const participants = input.participants
    .map((participant) => ({
      ...participant,
      personName: participant.personName.trim(),
    }))
    .filter((participant) => participant.personName.length > 0);

  const allocations =
    input.mode === "equal"
      ? allocateProportionally(
          totalAmount,
          participants.map((participant, index) => ({
            index,
            weight: participant.value || 1,
          })),
          decimals,
        )
      : input.mode === "amount"
        ? new Map(
            participants.map((participant, index) => [
              index,
              roundMoney(positive(participant.value), decimals),
            ]),
          )
        : input.mode === "percent"
          ? new Map(
              participants.map((participant, index) => [
                index,
                roundMoney(
                  (totalAmount * positive(participant.value)) / 100,
                  decimals,
                ),
              ]),
            )
          : allocateProportionally(
              totalAmount,
              participants.map((participant, index) => ({
                index,
                weight: positive(participant.value),
              })),
              decimals,
            );

  const computed = participants.map((participant, index) => ({
    isMe: Boolean(participant.isMe),
    personId: participant.personId,
    personName: participant.personName,
    shareAmount: roundMoney(allocations.get(index) ?? 0, decimals),
    splitMode: input.mode,
    splitValue:
      input.mode === "equal"
        ? 1
        : roundMoney(positive(participant.value), decimals),
  }));
  const totalAssigned = roundMoney(
    computed.reduce((sum, participant) => sum + participant.shareAmount, 0),
    decimals,
  );

  return {
    imbalance: roundMoney(totalAmount - totalAssigned, decimals),
    participants: computed,
    totalAssigned,
  };
}

export function summarizeCoverDebts(input: {
  covers: Array<{
    currency: string;
    date: string;
    id: string;
    reminderDays: number;
    title: string;
  }>;
  participants: Array<{
    coverExpenseId: string;
    id: string;
    isMe: boolean;
    personName: string;
    shareAmount: number;
  }>;
  settlements: Array<{ amount: number; participantId: string }>;
  today?: Date;
}) {
  const today = input.today ?? new Date();
  const settlementsByParticipant = new Map<string, number>();

  for (const settlement of input.settlements) {
    settlementsByParticipant.set(
      settlement.participantId,
      roundMoney(
        (settlementsByParticipant.get(settlement.participantId) ?? 0) +
          settlement.amount,
      ),
    );
  }

  const byPerson = new Map<
    string,
    {
      oldestOpenDate?: string;
      overdueCount: number;
      currency: string;
      personName: string;
      totalOwed: number;
    }
  >();

  for (const participant of input.participants) {
    if (participant.isMe) {
      continue;
    }

    const cover = input.covers.find((item) => item.id === participant.coverExpenseId);

    if (!cover) {
      continue;
    }

    const decimals = currencyDecimals(cover.currency);
    const settled = settlementsByParticipant.get(participant.id) ?? 0;
    const openAmount = roundMoney(participant.shareAmount - settled, decimals);

    if (openAmount <= 0) {
      continue;
    }

    const summaryKey = `${participant.personName}::${cover.currency}`;
    const existing = byPerson.get(summaryKey) ?? {
      currency: cover.currency,
      oldestOpenDate: undefined,
      overdueCount: 0,
      personName: participant.personName,
      totalOwed: 0,
    };
    const ageDays = Math.floor(
      (today.getTime() - parseLocalDate(cover.date).getTime()) / 86_400_000,
    );

    byPerson.set(summaryKey, {
      currency: cover.currency,
      oldestOpenDate:
        !existing.oldestOpenDate || cover.date < existing.oldestOpenDate
          ? cover.date
          : existing.oldestOpenDate,
      overdueCount:
        existing.overdueCount + (ageDays >= cover.reminderDays ? 1 : 0),
      personName: participant.personName,
      totalOwed: roundMoney(existing.totalOwed + openAmount, decimals),
    });
  }

  return Array.from(byPerson.values()).sort((a, b) =>
    b.totalOwed === a.totalOwed
      ? a.personName.localeCompare(b.personName)
      : b.totalOwed - a.totalOwed,
  );
}
