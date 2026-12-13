import { describe, expect, it } from 'vitest';
import { addDays, dateKey, diffDays, startOfWeek, weekDates, weekdayOf } from './dates.js';

describe('dates', () => {
  it('formats a date key in the given time zone, not UTC', () => {
    const d = new Date('2026-03-01T23:30:00Z'); // already Mar 2 in Berlin
    expect(dateKey(d, 'Europe/Berlin')).toBe('2026-03-02');
    expect(dateKey(d, 'UTC')).toBe('2026-03-01');
  });
  it('adds days across month boundaries', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
  it('computes day differences', () => {
    expect(diffDays('2026-03-01', '2026-03-04')).toBe(3);
    expect(diffDays('2026-03-04', '2026-03-01')).toBe(-3);
  });
  it('finds the week start for each configured weekday', () => {
    expect(weekdayOf('2026-09-19')).toBe(6); // Saturday
    expect(startOfWeek('2026-09-19', 6)).toBe('2026-09-19');
    expect(startOfWeek('2026-09-19', 1)).toBe('2026-09-14');
    expect(startOfWeek('2026-09-19', 0)).toBe('2026-09-13');
  });
  it('returns seven consecutive dates', () => {
    const w = weekDates('2026-09-16', 1);
    expect(w).toHaveLength(7);
    expect(w[0]).toBe('2026-09-14');
    expect(w[6]).toBe('2026-09-20');
  });
});
