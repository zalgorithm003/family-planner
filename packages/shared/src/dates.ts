/** Calendar-day helpers. A "date key" is always `YYYY-MM-DD` in the household time zone. */

export type DateKey = string;

const keyFormatters = new Map<string, Intl.DateTimeFormat>();

export function dateKey(date: Date, timeZone: string): DateKey {
  let f = keyFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    keyFormatters.set(timeZone, f);
  }
  return f.format(date);
}

function toUtc(key: DateKey): Date {
  return new Date(`${key}T00:00:00Z`);
}

export function addDays(key: DateKey, days: number): DateKey {
  const d = toUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(from: DateKey, to: DateKey): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday (matches `Date#getDay`). */
export function weekdayOf(key: DateKey): number {
  return toUtc(key).getUTCDay();
}

/** First day of the week containing `key`, given the configured first weekday. */
export function startOfWeek(key: DateKey, firstWeekday: number): DateKey {
  const offset = (weekdayOf(key) - firstWeekday + 7) % 7;
  return addDays(key, -offset);
}

export function weekDates(key: DateKey, firstWeekday: number): DateKey[] {
  const start = startOfWeek(key, firstWeekday);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function monthOf(key: DateKey): string {
  return key.slice(0, 7);
}

export const WEEK_START_TO_WEEKDAY = { saturday: 6, sunday: 0, monday: 1 } as const;
