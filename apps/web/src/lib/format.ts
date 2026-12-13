import type { DateKey } from '@planner/shared';

export function formatDay(
  key: DateKey,
  locale: string,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
): string {
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...opts }).format(new Date(`${key}T00:00:00Z`));
}

export const pctColor = (pct: number): string =>
  `color-mix(in srgb, ${pct >= 80 ? 'var(--ok)' : pct >= 50 ? 'var(--star)' : 'var(--danger)'} ${Math.max(18, pct * 0.55)}%, var(--surface-2))`;

export function inSleepWindow(now: Date, start: string, end: string): boolean {
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const cur = now.getHours() * 60 + now.getMinutes();
  const s = toMin(start);
  const e = toMin(end);
  return s === e ? false : s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

export function weatherEmoji(code: number | undefined): string {
  if (code === undefined) return '🌡️';
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code <= 48) return '🌫️';
  if (code <= 57) return '🌦️';
  if (code <= 67) return '🌧️';
  if (code <= 77) return '❄️';
  if (code <= 82) return '🌧️';
  if (code <= 86) return '🌨️';
  return '⛈️';
}
