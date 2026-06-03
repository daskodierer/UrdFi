// Civil-date helpers. Transaction dates are stored as "YYYY-MM-DD" civil dates.
// `new Date("YYYY-MM-DD")` parses as UTC midnight, so reading its local
// getMonth()/getDate() misbuckets days for users west of UTC (a day-1
// transaction can fall into the previous month). Parse to a local Date, or
// compare civil-date strings directly, instead.

export function parseLocalDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);

  if (!match) {
    return new Date(value);
  }

  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function isSameCalendarMonth(dateValue: string, month: Date): boolean {
  const date = parseLocalDate(dateValue);

  return (
    date.getFullYear() === month.getFullYear() &&
    date.getMonth() === month.getMonth()
  );
}

export function isSameCalendarDay(dateValue: string, day: Date): boolean {
  const date = parseLocalDate(dateValue);

  return (
    date.getFullYear() === day.getFullYear() &&
    date.getMonth() === day.getMonth() &&
    date.getDate() === day.getDate()
  );
}
