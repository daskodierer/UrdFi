import type {
  RecurringOccurrenceRecord,
  RecurringOccurrenceStatus,
  RecurringRule,
} from "@/lib/finance/types";

export type RecurringOccurrence = {
  amount: number;
  currency: string;
  occurrenceDate: string;
  recordId?: string;
  rule: RecurringRule;
  status: "scheduled" | RecurringOccurrenceStatus;
  transactionId?: string;
};

function parseDateKey(value: string) {
  const [year = "0", month = "1", day = "1"] = value.split("-");

  return new Date(Number(year), Number(month) - 1, Number(day));
}

function toDateKey(date: Date) {
  const copy = new Date(date);
  copy.setMinutes(copy.getMinutes() - copy.getTimezoneOffset());

  return copy.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);

  return copy;
}

function daysInMonth(year: number, monthIndex: number) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function addMonthsClamped(date: Date, months: number, targetDay: number) {
  const year = date.getFullYear();
  const monthIndex = date.getMonth() + months;
  const next = new Date(year, monthIndex, 1);
  const day = Math.min(targetDay, daysInMonth(next.getFullYear(), next.getMonth()));

  return new Date(next.getFullYear(), next.getMonth(), day);
}

function addYearsClamped(date: Date, years: number, monthOfYear: number, day: number) {
  const year = date.getFullYear() + years;
  const monthIndex = monthOfYear - 1;
  const clampedDay = Math.min(day, daysInMonth(year, monthIndex));

  return new Date(year, monthIndex, clampedDay);
}

function getRecordKey(ruleId: string, occurrenceDate: string) {
  return `${ruleId}::${occurrenceDate}`;
}

function normalizeInterval(value: number | undefined, fallback = 1) {
  return Math.max(Math.floor(Number.isFinite(value) ? Number(value) : fallback), 1);
}

function getFirstOccurrence(rule: RecurringRule) {
  const start = parseDateKey(rule.startDate);

  if (rule.cadence === "weekly" && rule.dayOfWeek !== undefined) {
    const copy = new Date(start);
    const delta = (rule.dayOfWeek - copy.getDay() + 7) % 7;

    return addDays(copy, delta);
  }

  if (rule.cadence === "monthly" && rule.dayOfMonth !== undefined) {
    const target = new Date(
      start.getFullYear(),
      start.getMonth(),
      Math.min(rule.dayOfMonth, daysInMonth(start.getFullYear(), start.getMonth())),
    );

    return target < start
      ? addMonthsClamped(target, 1, rule.dayOfMonth)
      : target;
  }

  if (
    rule.cadence === "yearly" &&
    rule.monthOfYear !== undefined &&
    rule.dayOfMonth !== undefined
  ) {
    const target = new Date(
      start.getFullYear(),
      rule.monthOfYear - 1,
      Math.min(
        rule.dayOfMonth,
        daysInMonth(start.getFullYear(), rule.monthOfYear - 1),
      ),
    );

    return target < start
      ? addYearsClamped(target, 1, rule.monthOfYear, rule.dayOfMonth)
      : target;
  }

  return start;
}

function getNextOccurrence(rule: RecurringRule, date: Date) {
  const interval = normalizeInterval(rule.interval);

  if (rule.cadence === "daily") {
    return addDays(date, interval);
  }

  if (rule.cadence === "weekly") {
    return addDays(date, interval * 7);
  }

  if (rule.cadence === "monthly") {
    return addMonthsClamped(
      date,
      interval,
      rule.dayOfMonth ?? parseDateKey(rule.startDate).getDate(),
    );
  }

  if (rule.cadence === "yearly") {
    const start = parseDateKey(rule.startDate);

    return addYearsClamped(
      date,
      interval,
      rule.monthOfYear ?? start.getMonth() + 1,
      rule.dayOfMonth ?? start.getDate(),
    );
  }

  return addDays(date, normalizeInterval(rule.customIntervalDays, interval));
}

export function generateRecurringOccurrences(input: {
  fromDate: string;
  records: RecurringOccurrenceRecord[];
  rules: RecurringRule[];
  toDate: string;
}) {
  const from = parseDateKey(input.fromDate);
  const to = parseDateKey(input.toDate);
  const recordsByOccurrence = new Map(
    input.records.map((record) => [
      getRecordKey(record.ruleId, record.occurrenceDate),
      record,
    ]),
  );
  const occurrences: RecurringOccurrence[] = [];

  for (const rule of input.rules) {
    if (rule.archived) {
      continue;
    }

    const end = rule.endDate ? parseDateKey(rule.endDate) : to;
    let occurrence = getFirstOccurrence(rule);
    let guard = 0;

    while (occurrence <= to && occurrence <= end && guard < 1_000) {
      const occurrenceDate = toDateKey(occurrence);

      if (occurrence >= from) {
        const record = recordsByOccurrence.get(
          getRecordKey(rule.id, occurrenceDate),
        );

        occurrences.push({
          amount: rule.amount,
          currency: rule.currency,
          occurrenceDate,
          recordId: record?.id,
          rule,
          status: record?.status ?? "scheduled",
          transactionId: record?.transactionId,
        });
      }

      occurrence = getNextOccurrence(rule, occurrence);
      guard += 1;
    }
  }

  return occurrences.sort((a, b) =>
    a.occurrenceDate === b.occurrenceDate
      ? a.rule.title.localeCompare(b.rule.title)
      : a.occurrenceDate.localeCompare(b.occurrenceDate),
  );
}

export function summarizeSubscriptionMonth(input: {
  currency: string;
  month: Date;
  records: RecurringOccurrenceRecord[];
  rules: RecurringRule[];
}) {
  const start = new Date(input.month.getFullYear(), input.month.getMonth(), 1);
  const end = new Date(input.month.getFullYear(), input.month.getMonth() + 1, 0);

  return generateRecurringOccurrences({
    fromDate: toDateKey(start),
    records: input.records,
    rules: input.rules.filter(
      (rule) =>
        rule.subscription &&
        rule.transactionType === "expense" &&
        rule.currency === input.currency,
    ),
    toDate: toDateKey(end),
  }).reduce(
    (summary, occurrence) => {
      if (occurrence.status === "skipped") {
        return summary;
      }

      return {
        count: summary.count + 1,
        total: summary.total + occurrence.amount,
      };
    },
    { count: 0, total: 0 },
  );
}
