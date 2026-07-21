// Formats a bare YYYY-MM-DD date for display in the local timezone.
//
// new Date("YYYY-MM-DD") parses as UTC midnight, so toLocaleDateString() renders
// the previous calendar day in negative-UTC zones — while storage and filtering
// compare the correct local date string. Build a Date from the date-only
// components so the displayed day matches the stored one. Anything that isn't a
// bare date (e.g. a full ISO timestamp) falls back to the default parse.
export function formatDateOnly(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);

  if (!match) {
    return new Date(value).toLocaleDateString();
  }

  const [, year, month, day] = match;

  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
  ).toLocaleDateString();
}
