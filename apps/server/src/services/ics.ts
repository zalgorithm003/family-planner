import type { ModuleData } from '@planner/shared';

const escapeText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Daily-recurring calendar events for a profile's alarms, importable into Google Calendar / Outlook. */
export function buildIcs(
  calendarName: string,
  alarms: ModuleData<'alarms'>['items'],
  lang: 'ar' | 'de',
  todayKey: string,
  now: Date,
): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Family Planner Kiosk//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];
  for (const a of alarms) {
    const start = `${todayKey.replace(/-/g, '')}T${a.time.replace(':', '')}00`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${a.id}@family-planner`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${start}`,
      'RRULE:FREQ=DAILY',
      `SUMMARY:${escapeText(`${a.icon} ${a.label[lang]}`.trim())}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
