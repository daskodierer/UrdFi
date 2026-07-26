"use client";

import {
  CalendarCheck,
  CheckCircle2,
  Edit3,
  Plus,
  Repeat,
  Save,
  SkipForward,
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
import { formatMoney, parseAmount } from "@/lib/currency";
import { parseLocalDate } from "@/lib/finance/dates";
import { formatDateOnly } from "@/lib/format-date";
import type {
  RecurringCadence,
  RecurringRule,
  RecurringRuleInput,
  RecurringTransactionType,
} from "@/lib/finance/types";
import {
  generateRecurringOccurrences,
  summarizeSubscriptionMonth,
} from "@/lib/recurring/engine";
import { cn } from "@/lib/utils";

type RecurringFormState = {
  amount: string;
  archived: boolean;
  cadence: RecurringCadence;
  categoryId: string;
  currency: string;
  customIntervalDays: string;
  dayOfMonth: string;
  dayOfWeek: string;
  endDate: string;
  interval: string;
  monthOfYear: string;
  notes: string;
  sourceId: string;
  startDate: string;
  subscription: boolean;
  tagsText: string;
  title: string;
  transactionType: RecurringTransactionType;
};

const CADENCE_OPTIONS: Array<{ label: string; value: RecurringCadence }> = [
  { label: "Daily", value: "daily" },
  { label: "Weekly", value: "weekly" },
  { label: "Monthly", value: "monthly" },
  { label: "Yearly", value: "yearly" },
  { label: "Custom days", value: "custom" },
];

const TYPE_OPTIONS: Array<{
  label: string;
  value: RecurringTransactionType;
}> = [
  { label: "Expense", value: "expense" },
  { label: "Income", value: "income" },
  { label: "Refund", value: "refund" },
  { label: "Correction", value: "correction" },
];

function todayInputValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());

  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);

  return copy;
}

function toDateKey(date: Date) {
  const copy = new Date(date);
  copy.setMinutes(copy.getMinutes() - copy.getTimezoneOffset());

  return copy.toISOString().slice(0, 10);
}

function splitTags(value: string) {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function createEmptyForm(sourceId = "", currency = "USD"): RecurringFormState {
  const today = todayInputValue();
  const date = new Date(today);

  return {
    amount: "",
    archived: false,
    cadence: "monthly",
    categoryId: "",
    currency,
    customIntervalDays: "10",
    dayOfMonth: String(date.getDate()),
    dayOfWeek: String(date.getDay()),
    endDate: "",
    interval: "1",
    monthOfYear: String(date.getMonth() + 1),
    notes: "",
    sourceId,
    startDate: today,
    subscription: true,
    tagsText: "",
    title: "",
    transactionType: "expense",
  };
}

function ruleToForm(rule: RecurringRule): RecurringFormState {
  return {
    amount: String(rule.amount),
    archived: rule.archived,
    cadence: rule.cadence,
    categoryId: rule.categoryId ?? "",
    currency: rule.currency,
    customIntervalDays: String(rule.customIntervalDays ?? rule.interval),
    dayOfMonth: String(rule.dayOfMonth ?? new Date(rule.startDate).getDate()),
    dayOfWeek: String(rule.dayOfWeek ?? new Date(rule.startDate).getDay()),
    endDate: rule.endDate ?? "",
    interval: String(rule.interval),
    monthOfYear: String(
      rule.monthOfYear ?? new Date(rule.startDate).getMonth() + 1,
    ),
    notes: rule.notes,
    sourceId: rule.sourceId,
    startDate: rule.startDate,
    subscription: rule.subscription,
    tagsText: rule.tags.join(", "),
    title: rule.title,
    transactionType: rule.transactionType,
  };
}

function formToInput(
  form: RecurringFormState,
  currency: string,
  sourceId: string,
): RecurringRuleInput {
  return {
    amount: parseAmount(form.amount),
    archived: form.archived,
    cadence: form.cadence,
    categoryId:
      form.transactionType === "expense" || form.transactionType === "refund"
        ? form.categoryId || undefined
        : undefined,
    currency,
    customIntervalDays:
      form.cadence === "custom"
        ? Math.max(Math.floor(parseAmount(form.customIntervalDays)), 1)
        : undefined,
    dayOfMonth:
      form.cadence === "monthly" || form.cadence === "yearly"
        ? Math.max(Math.floor(parseAmount(form.dayOfMonth)), 1)
        : undefined,
    dayOfWeek:
      form.cadence === "weekly"
        ? Math.min(Math.max(Math.floor(parseAmount(form.dayOfWeek)), 0), 6)
        : undefined,
    endDate: form.endDate || undefined,
    interval: Math.max(Math.floor(parseAmount(form.interval)), 1),
    monthOfYear:
      form.cadence === "yearly"
        ? Math.min(Math.max(Math.floor(parseAmount(form.monthOfYear)), 1), 12)
        : undefined,
    notes: form.notes.trim(),
    sourceId,
    startDate: form.startDate,
    subscription: form.subscription,
    tags: splitTags(form.tagsText),
    title: form.title.trim(),
    transactionType: form.transactionType,
  };
}

function cadenceLabel(rule: RecurringRule) {
  if (rule.cadence === "custom") {
    return `Every ${rule.customIntervalDays ?? rule.interval} days`;
  }

  if (rule.interval === 1) {
    return rule.cadence;
  }

  return `Every ${rule.interval} ${rule.cadence}`;
}

export default function RecurringPage() {
  const {
    addRecurringRule,
    categories,
    deleteRecurringRule,
    markRecurringOccurrencePaid,
    recurringOccurrences,
    recurringRules,
    settings,
    skipRecurringOccurrence,
    sources,
    updateRecurringRule,
  } = useFinance();
  const activeSources = sources.filter((source) => !source.archived);
  const activeCategories = categories.filter((category) => !category.archived);
  const defaultSource = activeSources[0] ?? sources[0];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RecurringFormState>(() =>
    createEmptyForm(
      defaultSource?.id ?? "",
      defaultSource?.currency ?? settings.primaryCurrency,
    ),
  );
  const [status, setStatus] = useState<string | null>(null);
  const effectiveSourceId = form.sourceId || defaultSource?.id || "";
  const effectiveSource = sources.find(
    (source) => source.id === effectiveSourceId,
  );
  const effectiveCurrency =
    effectiveSource?.currency ?? form.currency ?? settings.primaryCurrency;
  const horizonEnd = toDateKey(addDays(new Date(), 45));
  const upcoming = useMemo(
    () =>
      generateRecurringOccurrences({
        fromDate: todayInputValue(),
        records: recurringOccurrences,
        rules: recurringRules,
        toDate: horizonEnd,
      }),
    [horizonEnd, recurringOccurrences, recurringRules],
  );
  const openUpcoming = upcoming.filter(
    (occurrence) => occurrence.status === "scheduled",
  );
  // Scoped to the calendar month, not the 45-day horizon above: the Home tile
  // carries the same label and must report the same number.
  const monthKey = todayInputValue().slice(0, 7);
  const subscriptionSummary = useMemo(
    () =>
      summarizeSubscriptionMonth({
        currency: settings.primaryCurrency,
        month: parseLocalDate(`${monthKey}-01`),
        records: recurringOccurrences,
        rules: recurringRules,
      }),
    [monthKey, recurringOccurrences, recurringRules, settings.primaryCurrency],
  );
  const canSave =
    form.title.trim().length > 0 &&
    effectiveSourceId.length > 0 &&
    form.startDate.length > 0 &&
    parseAmount(form.amount) > 0 &&
    parseAmount(form.interval) > 0 &&
    (form.cadence !== "custom" || parseAmount(form.customIntervalDays) > 0);

  function updateForm(patch: Partial<RecurringFormState>) {
    setForm((current) => ({
      ...current,
      ...patch,
    }));
  }

  function resetForm() {
    setEditingId(null);
    setForm(
      createEmptyForm(
        defaultSource?.id ?? "",
        defaultSource?.currency ?? settings.primaryCurrency,
      ),
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSave) {
      return;
    }

    if (editingId) {
      await updateRecurringRule(
        editingId,
        formToInput(form, effectiveCurrency, effectiveSourceId),
      );
      setStatus("Recurring rule updated.");
    } else {
      await addRecurringRule(
        formToInput(form, effectiveCurrency, effectiveSourceId),
      );
      setStatus("Recurring rule added.");
    }

    resetForm();
  }

  async function markPaid(ruleId: string, occurrenceDate: string) {
    await markRecurringOccurrencePaid({ occurrenceDate, ruleId });
    setStatus("Occurrence marked paid.");
  }

  async function skip(ruleId: string, occurrenceDate: string) {
    await skipRecurringOccurrence({ occurrenceDate, ruleId });
    setStatus("Occurrence skipped.");
  }

  return (
    <div className="grid gap-6 2xl:grid-cols-[430px_minmax(0,1fr)]">
      <section className="rounded-lg border bg-card p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Repeat aria-hidden="true" className="h-7 w-7 text-primary" />
            <div>
              <h1 className="text-2xl font-semibold">Recurring</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {editingId ? "Edit rule" : "Add rule"}
              </p>
            </div>
          </div>
          {editingId ? (
            <Button onClick={resetForm} size="sm" type="button" variant="outline">
              <X aria-hidden="true" className="h-4 w-4" />
              Cancel
            </Button>
          ) : null}
        </div>

        {status ? <Badge className="mb-4">{status}</Badge> : null}

        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="recurring-title">Title</Label>
            <Input
              id="recurring-title"
              onChange={(event) => updateForm({ title: event.target.value })}
              placeholder="Netflix"
              value={form.title}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="recurring-type">Type</Label>
              <Select
                id="recurring-type"
                onChange={(event) =>
                  updateForm({
                    transactionType: event.target.value as RecurringTransactionType,
                  })
                }
                value={form.transactionType}
              >
                {TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="recurring-amount">Amount</Label>
              <Input
                id="recurring-amount"
                inputMode="decimal"
                onChange={(event) => updateForm({ amount: event.target.value })}
                value={form.amount}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="recurring-source">Source</Label>
              <Select
                id="recurring-source"
                onChange={(event) => {
                  const source = sources.find(
                    (item) => item.id === event.target.value,
                  );

                  updateForm({
                    currency: source?.currency ?? form.currency,
                    sourceId: event.target.value,
                  });
                }}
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
              <Label htmlFor="recurring-category">Category</Label>
              <Select
                id="recurring-category"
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
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="recurring-cadence">Cadence</Label>
              <Select
                id="recurring-cadence"
                onChange={(event) =>
                  updateForm({ cadence: event.target.value as RecurringCadence })
                }
                value={form.cadence}
              >
                {CADENCE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="recurring-interval">Interval</Label>
              <Input
                id="recurring-interval"
                inputMode="numeric"
                onChange={(event) => updateForm({ interval: event.target.value })}
                value={form.interval}
              />
            </div>
          </div>

          {form.cadence === "custom" ? (
            <div className="space-y-2">
              <Label htmlFor="recurring-custom-days">Custom days</Label>
              <Input
                id="recurring-custom-days"
                inputMode="numeric"
                onChange={(event) =>
                  updateForm({ customIntervalDays: event.target.value })
                }
                value={form.customIntervalDays}
              />
            </div>
          ) : null}

          {form.cadence === "weekly" ? (
            <div className="space-y-2">
              <Label htmlFor="recurring-weekday">Weekday</Label>
              <Select
                id="recurring-weekday"
                onChange={(event) => updateForm({ dayOfWeek: event.target.value })}
                value={form.dayOfWeek}
              >
                {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
                  (day, index) => (
                    <option key={day} value={index}>
                      {day}
                    </option>
                  ),
                )}
              </Select>
            </div>
          ) : null}

          {(form.cadence === "monthly" || form.cadence === "yearly") ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {form.cadence === "yearly" ? (
                <div className="space-y-2">
                  <Label htmlFor="recurring-month">Month</Label>
                  <Input
                    id="recurring-month"
                    inputMode="numeric"
                    onChange={(event) =>
                      updateForm({ monthOfYear: event.target.value })
                    }
                    value={form.monthOfYear}
                  />
                </div>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="recurring-day">Day</Label>
                <Input
                  id="recurring-day"
                  inputMode="numeric"
                  onChange={(event) =>
                    updateForm({ dayOfMonth: event.target.value })
                  }
                  value={form.dayOfMonth}
                />
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="recurring-start">Start</Label>
              <Input
                id="recurring-start"
                onChange={(event) => updateForm({ startDate: event.target.value })}
                type="date"
                value={form.startDate}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recurring-end">End</Label>
              <Input
                id="recurring-end"
                onChange={(event) => updateForm({ endDate: event.target.value })}
                type="date"
                value={form.endDate}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="recurring-tags">Tags</Label>
            <Input
              id="recurring-tags"
              onChange={(event) => updateForm({ tagsText: event.target.value })}
              value={form.tagsText}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="recurring-notes">Notes</Label>
            <Textarea
              id="recurring-notes"
              onChange={(event) => updateForm({ notes: event.target.value })}
              value={form.notes}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
              <input
                checked={form.subscription}
                className="h-4 w-4"
                onChange={(event) =>
                  updateForm({ subscription: event.target.checked })
                }
                type="checkbox"
              />
              Subscription
            </label>
            <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
              <input
                checked={form.archived}
                className="h-4 w-4"
                onChange={(event) => updateForm({ archived: event.target.checked })}
                type="checkbox"
              />
              Archived
            </label>
          </div>

          <Button className="w-full" disabled={!canSave} type="submit">
            {editingId ? (
              <Save aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Plus aria-hidden="true" className="h-4 w-4" />
            )}
            {editingId ? "Save rule" : "Add rule"}
          </Button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Rules</p>
            <p className="mt-1 text-2xl font-semibold">
              {recurringRules.filter((rule) => !rule.archived).length}
            </p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Upcoming</p>
            <p className="mt-1 text-2xl font-semibold">{openUpcoming.length}</p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-xs text-muted-foreground">Subscriptions</p>
            <p className="mt-1 text-2xl font-semibold">
              {formatMoney(subscriptionSummary.total, settings.primaryCurrency)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {subscriptionSummary.count} this month
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming</CardTitle>
            <CardDescription>Next 45 days.</CardDescription>
          </CardHeader>
          <CardContent>
            {upcoming.length > 0 ? (
              <div className="grid gap-3">
                {upcoming.slice(0, 12).map((occurrence) => (
                  <div
                    className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                    key={`${occurrence.rule.id}-${occurrence.occurrenceDate}`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{occurrence.rule.title}</p>
                        <Badge>{occurrence.status}</Badge>
                        {occurrence.rule.subscription ? (
                          <Badge>Subscription</Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {formatDateOnly(occurrence.occurrenceDate)} -{" "}
                        {formatMoney(occurrence.amount, occurrence.currency)}
                      </p>
                    </div>
                    {occurrence.status === "scheduled" ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          onClick={() =>
                            markPaid(
                              occurrence.rule.id,
                              occurrence.occurrenceDate,
                            )
                          }
                          size="sm"
                          type="button"
                        >
                          <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                          Paid
                        </Button>
                        <Button
                          onClick={() =>
                            skip(
                              occurrence.rule.id,
                              occurrence.occurrenceDate,
                            )
                          }
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          <SkipForward aria-hidden="true" className="h-4 w-4" />
                          Skip
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No upcoming payments" />
            )}
          </CardContent>
        </Card>

        {recurringRules.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">
            {recurringRules.map((rule) => {
              const source = sources.find((item) => item.id === rule.sourceId);
              const category = categories.find(
                (item) => item.id === rule.categoryId,
              );

              return (
                <Card className={cn(rule.archived && "opacity-70")} key={rule.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle>{rule.title}</CardTitle>
                        <CardDescription>
                          {cadenceLabel(rule)} -{" "}
                          {source?.name ?? "Missing source"}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge>{rule.transactionType}</Badge>
                        {rule.subscription ? <Badge>Subscription</Badge> : null}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Amount</p>
                        <p className="text-sm font-medium">
                          {formatMoney(rule.amount, rule.currency)}
                        </p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Start</p>
                        <p className="text-sm font-medium">{rule.startDate}</p>
                      </div>
                      <div className="rounded-md border p-3">
                        <p className="text-xs text-muted-foreground">Category</p>
                        <p className="text-sm font-medium">
                          {category?.name ?? "None"}
                        </p>
                      </div>
                    </div>

                    {rule.notes ? (
                      <p className="text-sm leading-6 text-muted-foreground">
                        {rule.notes}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => {
                          setEditingId(rule.id);
                          setForm(ruleToForm(rule));
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Edit3 aria-hidden="true" className="h-4 w-4" />
                        Edit
                      </Button>
                      <Button
                        onClick={() => deleteRecurringRule(rule.id)}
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
          <EmptyState
            className="min-h-36"
            title="No recurring rules"
          />
        )}

        {openUpcoming.length > 0 ? (
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2">
              <CalendarCheck aria-hidden="true" className="h-5 w-5 text-primary" />
              <p className="text-sm font-medium">Mark paid creates a transaction.</p>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
