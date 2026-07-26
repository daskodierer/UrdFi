"use client";

import {
  Bell,
  CheckCircle2,
  Clipboard,
  Plus,
  Save,
  Split,
  Trash2,
  X,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";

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
import { computeCoverSplit, summarizeCoverDebts } from "@/lib/cover/math";
import { formatMoney, parseAmount } from "@/lib/currency";
import { parseLocalDate } from "@/lib/finance/dates";
import { formatDateOnly } from "@/lib/format-date";
import type {
  CoverParticipant,
  CoverSplitMode,
  Person,
  Source,
  Transaction,
} from "@/lib/finance/types";
import { createId } from "@/lib/id";
import { cn } from "@/lib/utils";

type ParticipantDraft = {
  isMe: boolean;
  localId: string;
  personId?: string;
  personName: string;
  value: string;
};

const SPLIT_MODES: Array<{ label: string; value: CoverSplitMode }> = [
  { label: "Equal", value: "equal" },
  { label: "Amount", value: "amount" },
  { label: "Percent", value: "percent" },
  { label: "Shares", value: "shares" },
];

function todayInputValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());

  return date.toISOString().slice(0, 10);
}

function createParticipantDraft(input: Partial<ParticipantDraft> = {}) {
  return {
    isMe: false,
    localId: createId("draft"),
    personId: undefined,
    personName: "",
    value: "1",
    ...input,
  };
}

function transactionLabel(transaction: Transaction) {
  return `${transaction.date.slice(0, 10)} · ${transaction.title}`;
}

function sourceLabel(source: Source) {
  return `${source.name} (${source.currency})`;
}

function personLabel(person: Person) {
  return person.phone || person.email
    ? `${person.name} · ${person.phone || person.email}`
    : person.name;
}

function amountSettled(
  participantId: string,
  settlements: Array<{ amount: number; participantId: string }>,
) {
  return settlements
    .filter((settlement) => settlement.participantId === participantId)
    .reduce((sum, settlement) => sum + settlement.amount, 0);
}

// Must match summarizeCoverDebts' age math, or the per-cover badge and the
// "Overdue reminders" tile disagree by a day west/east of UTC.
function coverAgeDays(date: string) {
  return Math.max(
    0,
    Math.floor((Date.now() - parseLocalDate(date).getTime()) / 86_400_000),
  );
}

export default function CoverPage() {
  const {
    addCoverExpense,
    coverExpenses,
    coverParticipants,
    coverSettlements,
    deleteCoverExpense,
    people,
    settleCoverParticipant,
    sources,
    transactions,
  } = useFinance();
  const activePeople = people.filter((person) => !person.archived);
  const activeSources = sources.filter((source) => !source.archived);
  const expenseTransactions = useMemo(
    () =>
      transactions
        .filter((transaction) => transaction.type === "expense")
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions],
  );
  const [transactionId, setTransactionId] = useState("");
  const selectedTransaction = transactions.find(
    (transaction) => transaction.id === transactionId,
  );
  const [title, setTitle] = useState("");
  const [reminderDays, setReminderDays] = useState("7");
  const [splitMode, setSplitMode] = useState<CoverSplitMode>("equal");
  const [includeMe, setIncludeMe] = useState(true);
  const [participants, setParticipants] = useState<ParticipantDraft[]>([
    createParticipantDraft({
      isMe: true,
      personName: "Me",
      value: "1",
    }),
    createParticipantDraft({ value: "1" }),
  ]);
  const [settlementSourceId, setSettlementSourceId] = useState(
    activeSources[0]?.id ?? "",
  );
  const [settlementDate, setSettlementDate] = useState(todayInputValue());
  const [status, setStatus] = useState<string | null>(null);
  const effectiveSettlementSourceId =
    settlementSourceId || activeSources[0]?.id || "";
  const activeParticipantDrafts = participants.filter(
    (participant) => includeMe || !participant.isMe,
  );
  const computedSplit = computeCoverSplit({
    currency: selectedTransaction?.currency ?? "USD",
    mode: splitMode,
    participants: activeParticipantDrafts.map((participant) => ({
      isMe: participant.isMe,
      personId: participant.personId,
      personName: participant.personName,
      value: parseAmount(participant.value),
    })),
    totalAmount: selectedTransaction?.amount ?? 0,
  });
  const canCreate =
    Boolean(selectedTransaction) &&
    computedSplit.participants.length > 0 &&
    computedSplit.participants.some((participant) => !participant.isMe) &&
    Math.abs(computedSplit.imbalance) < 0.01;
  const debtSummaries = summarizeCoverDebts({
    covers: coverExpenses,
    participants: coverParticipants,
    settlements: coverSettlements,
  });
  const openParticipants = coverParticipants
    .map((participant) => {
      const cover = coverExpenses.find(
        (item) => item.id === participant.coverExpenseId,
      );
      const settled = amountSettled(participant.id, coverSettlements);
      const remaining = participant.shareAmount - settled;

      return {
        cover,
        participant,
        remaining,
        settled,
      };
    })
    .filter(
      (item): item is {
        cover: NonNullable<typeof item.cover>;
        participant: CoverParticipant;
        remaining: number;
        settled: number;
      } => Boolean(item.cover) && !item.participant.isMe && item.remaining > 0,
    )
    .sort((a, b) => a.cover.date.localeCompare(b.cover.date));

  function onSelectTransaction(id: string) {
    const transaction = transactions.find((item) => item.id === id);

    setTransactionId(id);

    if (transaction) {
      setTitle(transaction.title);
    }
  }

  function updateParticipant(
    localId: string,
    patch: Partial<ParticipantDraft>,
  ) {
    setParticipants((current) =>
      current.map((participant) =>
        participant.localId === localId
          ? {
              ...participant,
              ...patch,
            }
          : participant,
      ),
    );
  }

  function selectPerson(localId: string, personId: string) {
    const person = activePeople.find((item) => item.id === personId);

    if (!person) {
      updateParticipant(localId, {
        personId: undefined,
      });
      return;
    }

    updateParticipant(localId, {
      personId: person.id,
      personName: person.name,
    });
  }

  function removeParticipant(localId: string) {
    setParticipants((current) =>
      current.filter((participant) => participant.localId !== localId),
    );
  }

  function resetForm() {
    setTransactionId("");
    setTitle("");
    setReminderDays("7");
    setSplitMode("equal");
    setIncludeMe(true);
    setParticipants([
      createParticipantDraft({
        isMe: true,
        personName: "Me",
        value: "1",
      }),
      createParticipantDraft({ value: "1" }),
    ]);
  }

  async function onCreateCover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedTransaction || !canCreate) {
      return;
    }

    await addCoverExpense({
      currency: selectedTransaction.currency,
      date: selectedTransaction.date.slice(0, 10),
      participants: computedSplit.participants.map((participant) => ({
        isMe: participant.isMe,
        personId: participant.personId,
        personName: participant.personName,
        shareAmount: participant.shareAmount,
        splitMode: participant.splitMode,
        splitValue: participant.splitValue,
      })),
      reminderDays: Math.max(parseAmount(reminderDays), 1),
      title: title.trim() || selectedTransaction.title,
      totalAmount: selectedTransaction.amount,
      transactionId: selectedTransaction.id,
    });
    setStatus("Cover expense created.");
    resetForm();
  }

  async function settleParticipant(
    coverId: string,
    participantId: string,
    amount: number,
  ) {
    if (!effectiveSettlementSourceId || amount <= 0) {
      return;
    }

    await settleCoverParticipant({
      amount,
      coverExpenseId: coverId,
      date: settlementDate,
      notes: "Cover settlement.",
      participantId,
      sourceId: effectiveSettlementSourceId,
    });
    setStatus("Settlement recorded.");
  }

  async function copyReminder(input: {
    coverTitle: string;
    currency: string;
    personName: string;
    remaining: number;
  }) {
    const text = `Hi ${input.personName}, friendly reminder for ${formatMoney(
      input.remaining,
      input.currency,
    )} from ${input.coverTitle}.`;

    try {
      await navigator.clipboard.writeText(text);
      setStatus("Reminder copied.");
    } catch {
      // Don't stuff the whole sentence into the status pill; the reminder text is
      // already shown in a copyable field on each open cover below.
      setStatus("Couldn't copy automatically; copy the reminder text below.");
    }
  }

  return (
    <div className="grid gap-6 2xl:grid-cols-[440px_minmax(0,1fr)]">
      <section className="rounded-lg border bg-card p-5">
        <div className="mb-5 flex items-center gap-3">
          <Split aria-hidden="true" className="h-7 w-7 text-primary" />
          <div>
            <h1 className="text-2xl font-semibold">Cover</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Create from an expense
            </p>
          </div>
        </div>

        {status ? <Badge className="mb-4">{status}</Badge> : null}

        <form className="space-y-5" onSubmit={onCreateCover}>
          <div className="space-y-2">
            <Label htmlFor="cover-transaction">Expense</Label>
            <Select
              id="cover-transaction"
              onChange={(event) => onSelectTransaction(event.target.value)}
              value={transactionId}
            >
              <option value="">Select transaction</option>
              {expenseTransactions.map((transaction) => (
                <option key={transaction.id} value={transaction.id}>
                  {transactionLabel(transaction)} ·{" "}
                  {formatMoney(transaction.amount, transaction.currency)}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="cover-title">Title</Label>
              <Input
                id="cover-title"
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Dinner"
                value={title}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cover-mode">Split</Label>
              <Select
                id="cover-mode"
                onChange={(event) =>
                  setSplitMode(event.target.value as CoverSplitMode)
                }
                value={splitMode}
              >
                {SPLIT_MODES.map((mode) => (
                  <option key={mode.value} value={mode.value}>
                    {mode.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="cover-reminder">Reminder days</Label>
              <Input
                id="cover-reminder"
                inputMode="numeric"
                onChange={(event) => setReminderDays(event.target.value)}
                value={reminderDays}
              />
            </div>
          </div>

          <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
            <input
              checked={includeMe}
              className="h-4 w-4"
              onChange={(event) => setIncludeMe(event.target.checked)}
              type="checkbox"
            />
            Include me in the split
          </label>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label>Participants</Label>
              <Button
                onClick={() =>
                  setParticipants((current) => [
                    ...current,
                    createParticipantDraft({ value: splitMode === "percent" ? "0" : "1" }),
                  ])
                }
                size="sm"
                type="button"
                variant="outline"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                Add
              </Button>
            </div>

            {participants.map((participant) =>
              participant.isMe && !includeMe ? null : (
                <div
                  className="grid gap-2 rounded-md border p-3"
                  key={participant.localId}
                >
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Select
                      aria-label="Contact"
                      disabled={participant.isMe}
                      onChange={(event) =>
                        selectPerson(participant.localId, event.target.value)
                      }
                      value={participant.personId ?? ""}
                    >
                      <option value="">Ad hoc</option>
                      {activePeople.map((person) => (
                        <option key={person.id} value={person.id}>
                          {personLabel(person)}
                        </option>
                      ))}
                    </Select>
                    <Input
                      aria-label="Name"
                      disabled={participant.isMe}
                      onChange={(event) =>
                        updateParticipant(participant.localId, {
                          personName: event.target.value,
                        })
                      }
                      placeholder="Name"
                      value={participant.personName}
                    />
                    <Button
                      aria-label={`Remove ${participant.personName || "participant"}`}
                      disabled={participant.isMe}
                      onClick={() => removeParticipant(participant.localId)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </div>

                  {splitMode !== "equal" ? (
                    <div className="space-y-2">
                      <Label htmlFor={`${participant.localId}-value`}>
                        {splitMode === "amount"
                          ? "Amount"
                          : splitMode === "percent"
                            ? "Percent"
                            : "Shares"}
                      </Label>
                      <Input
                        id={`${participant.localId}-value`}
                        inputMode="decimal"
                        onChange={(event) =>
                          updateParticipant(participant.localId, {
                            value: event.target.value,
                          })
                        }
                        value={participant.value}
                      />
                    </div>
                  ) : null}
                </div>
              ),
            )}
          </div>

          <div className="rounded-md border p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">Assigned</span>
              <span className="text-sm font-medium">
                {formatMoney(
                  computedSplit.totalAssigned,
                  selectedTransaction?.currency ?? "USD",
                )}
              </span>
            </div>
            {Math.abs(computedSplit.imbalance) >= 0.01 ? (
              <p className="mt-2 text-xs text-destructive">
                Balance the split by{" "}
                {formatMoney(
                  computedSplit.imbalance,
                  selectedTransaction?.currency ?? "USD",
                )}
                .
              </p>
            ) : null}
            {computedSplit.participants.length > 0 ? (
              <div className="mt-3 space-y-2">
                {computedSplit.participants.map((participant) => (
                  <div
                    className="flex items-center justify-between gap-3 text-sm"
                    key={`${participant.personName}-${participant.isMe}`}
                  >
                    <span className={cn(participant.isMe && "text-muted-foreground")}>
                      {participant.personName}
                    </span>
                    <span>
                      {formatMoney(
                        participant.shareAmount,
                        selectedTransaction?.currency ?? "USD",
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <Button className="w-full" disabled={!canCreate} type="submit">
            <Save aria-hidden="true" className="h-4 w-4" />
            Create cover
          </Button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">People owed</p>
            <p className="mt-1 text-2xl font-semibold">{debtSummaries.length}</p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Open covers</p>
            <p className="mt-1 text-2xl font-semibold">
              {new Set(openParticipants.map((item) => item.cover.id)).size}
            </p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Overdue reminders</p>
            <p className="mt-1 text-2xl font-semibold">
              {debtSummaries.reduce(
                (sum, summary) => sum + summary.overdueCount,
                0,
              )}
            </p>
          </div>
        </div>

        {debtSummaries.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {debtSummaries.map((summary) => (
              <Card key={summary.personName}>
                <CardHeader className="pb-3">
                  <CardTitle>{summary.personName}</CardTitle>
                  <CardDescription>
                    Oldest:{" "}
                    {summary.oldestOpenDate
                      ? formatDateOnly(summary.oldestOpenDate)
                      : "None"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between gap-3">
                  <p className="text-xl font-semibold">
                    {formatMoney(summary.totalOwed, summary.currency)}
                  </p>
                  {summary.overdueCount > 0 ? (
                    <Badge>
                      <Bell aria-hidden="true" className="mr-1 h-3 w-3" />
                      {summary.overdueCount}
                    </Badge>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Settle</CardTitle>
            <CardDescription>
              Pick where incoming repayments are recorded.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="settlement-source">Source</Label>
              <Select
                id="settlement-source"
                onChange={(event) => setSettlementSourceId(event.target.value)}
                value={effectiveSettlementSourceId}
              >
                <option value="">Select source</option>
                {activeSources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {sourceLabel(source)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="settlement-date">Date</Label>
              <Input
                id="settlement-date"
                onChange={(event) => setSettlementDate(event.target.value)}
                type="date"
                value={settlementDate}
              />
            </div>
          </CardContent>
        </Card>

        {openParticipants.length > 0 ? (
          <div className="grid gap-3">
            {openParticipants.map(({ cover, participant, remaining, settled }) => {
              const ageDays = coverAgeDays(cover.date);
              const overdue = ageDays >= cover.reminderDays;

              return (
                <Card key={participant.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle>{cover.title}</CardTitle>
                        <CardDescription>
                          {participant.personName} ·{" "}
                          {formatDateOnly(cover.date)}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge>{ageDays}d old</Badge>
                        {overdue ? <Badge>Reminder due</Badge> : null}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Share</p>
                        <p className="text-sm font-medium">
                          {formatMoney(participant.shareAmount, cover.currency)}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Settled</p>
                        <p className="text-sm font-medium">
                          {formatMoney(settled, cover.currency)}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Open</p>
                        <p className="text-sm font-medium">
                          {formatMoney(remaining, cover.currency)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={!effectiveSettlementSourceId}
                        onClick={() =>
                          settleParticipant(cover.id, participant.id, remaining)
                        }
                        size="sm"
                        type="button"
                      >
                        <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                        Settle
                      </Button>
                      <Button
                        onClick={() =>
                          copyReminder({
                            coverTitle: cover.title,
                            currency: cover.currency,
                            personName: participant.personName,
                            remaining,
                          })
                        }
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Clipboard aria-hidden="true" className="h-4 w-4" />
                        Reminder
                      </Button>
                      <Button
                        onClick={() => deleteCoverExpense(cover.id)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                        Delete cover
                      </Button>
                    </div>

                    <Textarea
                      aria-label="Reminder text"
                      readOnly
                      value={`Hi ${participant.personName}, friendly reminder for ${formatMoney(
                        remaining,
                        cover.currency,
                      )} from ${cover.title}.`}
                    />
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No open cover expenses" />
        )}
      </section>
    </div>
  );
}
